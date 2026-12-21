import {NextResponse} from "next/server";
import {currentAdminSession,currentUser,isAdmin,database} from "@/lib/auth";
import {ensureUnlisted} from "@/lib/unlisted-management";
export const dynamic="force-dynamic";
const bad=(error:string,status=400)=>NextResponse.json({error},{status,headers:{"Cache-Control":"no-store"}});
async function identity(){const u=await currentAdminSession()||await currentUser();return u?.id&&await isAdmin(u.id)?u:null}
function originOK(req:Request){try{return new URL(String(req.headers.get("origin"))).host===(req.headers.get("x-forwarded-host")||req.headers.get("host")||new URL(req.url).host).split(",")[0].trim()}catch{return false}}
export async function GET(req:Request){
 const u=await identity();if(!u)return bad("FORBIDDEN",403);
 try{await ensureUnlisted();const filter=new URL(req.url).searchParams.get("status")||"PENDING";
 if(!["PENDING","APPROVED","REJECTED","ALL"].includes(filter))return bad("INVALID_STATUS");
 const r=await database().query(`SELECT i.id,i.member_id,i.security_id,i.qty,i.declared_unit_price,i.declaration,i.evidence_reference,i.status,i.review_note,i.external_confirmation,i.requested_at,i.reviewed_at,u.username,mp.legal_name,s.name,s.code,s.type
 FROM hfm_unlisted_inbound_requests i JOIN km_users u ON u.id=i.member_id
 LEFT JOIN km_member_profiles mp ON mp.user_id=i.member_id
 JOIN hfm_unlisted_securities s ON s.id=i.security_id
 WHERE ($1='ALL' OR i.status=$1)
 ORDER BY CASE WHEN i.status='PENDING' THEN 0 ELSE 1 END,i.requested_at DESC LIMIT 250`,[filter]);
 return NextResponse.json({requests:r.rows},{headers:{"Cache-Control":"no-store, private"}})
 }catch(e){console.error("ADMIN_INBOUND_LIST_FAILED",e instanceof Error?e.message:"ERROR");return bad("INBOUND_LIST_FAILED",503)}
}
export async function POST(req:Request){
 const actor=await identity();if(!actor)return bad("FORBIDDEN",403);if(!originOK(req))return bad("INVALID_ORIGIN",403);
 const b=await req.json().catch(()=>null),id=String(b?.id||""),decision=String(b?.decision||""),reason=String(b?.reason||"").trim(),confirmation=String(b?.externalConfirmation||"").trim();
 if(!/^[0-9a-f-]{36}$/i.test(id)||!["APPROVED","REJECTED"].includes(decision)||reason.length<8||reason.length>500)return bad("INVALID_REVIEW");
 if(decision==="APPROVED"&&(confirmation.length<8||confirmation.length>180||b?.externalVerified!==true))return bad("EXTERNAL_EVIDENCE_REQUIRED");
 try{await ensureUnlisted();const c=await database().connect();try{
  await c.query("BEGIN");
  const reqRow=(await c.query("SELECT * FROM hfm_unlisted_inbound_requests WHERE id=$1 FOR UPDATE",[id])).rows[0];
  if(!reqRow||reqRow.status!=="PENDING"){await c.query("ROLLBACK");return bad("NOT_PENDING",409)}
  if(decision==="APPROVED"){
   await c.query("INSERT INTO hfm_unlisted_positions(member_id,security_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[reqRow.member_id,reqRow.security_id]);
   const p=(await c.query("SELECT qty,reserved,cost FROM hfm_unlisted_positions WHERE member_id=$1 AND security_id=$2 FOR UPDATE",[reqRow.member_id,reqRow.security_id])).rows[0];
   const newQty=BigInt(p.qty)+BigInt(reqRow.qty);
   const newCost=Number(p.cost)+Number(reqRow.declared_unit_price)*Number(reqRow.qty);
   if(newQty>BigInt(1000000000)||!Number.isFinite(newCost)||newCost>1e16)throw Error("POSITION_OVERFLOW");
   await c.query("UPDATE hfm_unlisted_positions SET qty=$3,cost=$4,updated_at=NOW() WHERE member_id=$1 AND security_id=$2",[reqRow.member_id,reqRow.security_id,newQty.toString(),newCost.toFixed(2)]);
   await c.query("INSERT INTO hfm_unlisted_events(member_id,security_id,action,qty,unit_price,before_state,after_state,actor_id) VALUES($1,$2,'VERIFIED_INBOUND',$3,$4,$5::jsonb,$6::jsonb,$7)",[
    reqRow.member_id,reqRow.security_id,reqRow.qty,reqRow.declared_unit_price,
    JSON.stringify({qty:p.qty,reserved:p.reserved,cost:p.cost}),
    JSON.stringify({qty:newQty.toString(),reserved:p.reserved,cost:newCost.toFixed(2),externalConfirmation:confirmation,inboundRequestId:id}),actor.id
   ]);
  }
  await c.query("UPDATE hfm_unlisted_inbound_requests SET status=$2,review_note=$3,external_confirmation=$4,reviewer_id=$5,reviewed_at=NOW() WHERE id=$1",[id,decision,reason,decision==="APPROVED"?confirmation:null,actor.id]);
  await c.query("INSERT INTO hfm_unlisted_audit(actor_id,action,member_id,security_id,detail) VALUES($1,$2,$3,$4,$5::jsonb)",[actor.id,"INBOUND_"+decision,reqRow.member_id,reqRow.security_id,JSON.stringify({id,qty:reqRow.qty,unitPrice:reqRow.declared_unit_price,reason,externalConfirmation:decision==="APPROVED"?confirmation:null})]);
  await c.query("COMMIT");return NextResponse.json({ok:true,status:decision});
 }catch(e){await c.query("ROLLBACK").catch(()=>{});throw e}finally{c.release()}}
 catch(e){console.error("ADMIN_INBOUND_REVIEW_FAILED",e instanceof Error?e.message:"ERROR");return bad("INBOUND_REVIEW_FAILED",503)}
}
