import {NextResponse} from "next/server";
import {currentUser,database} from "@/lib/auth";
import {ensureUnlisted,integer,money} from "@/lib/unlisted-management";
import {enqueueAlert} from "@/lib/telegram-alerts";
export const dynamic="force-dynamic";
const bad=(error:string,status=400)=>NextResponse.json({error},{status,headers:{"Cache-Control":"no-store"}});
function originOK(req:Request){try{return new URL(String(req.headers.get("origin"))).host===(req.headers.get("x-forwarded-host")||req.headers.get("host")||new URL(req.url).host).split(",")[0].trim()}catch{return false}}
export async function GET(){
 const u=await currentUser();if(!u?.id)return bad("LOGIN_REQUIRED",401);
 try{await ensureUnlisted();const r=await database().query(`SELECT i.id,i.security_id,i.qty,i.declared_unit_price,i.declaration,i.evidence_reference,i.status,i.review_note,i.requested_at,i.reviewed_at,s.code,s.name,s.type
 FROM hfm_unlisted_inbound_requests i JOIN hfm_unlisted_securities s ON s.id=i.security_id
 WHERE i.member_id=$1 ORDER BY i.requested_at DESC LIMIT 100`,[u.id]);return NextResponse.json({requests:r.rows},{headers:{"Cache-Control":"no-store, private"}})}catch(e){console.error("UNLISTED_INBOUND_LIST_ERROR",e instanceof Error?e.message:"ERROR");return bad("INBOUND_UNAVAILABLE",503)}
}
export async function POST(req:Request){
 const u=await currentUser();if(!u?.id)return bad("LOGIN_REQUIRED",401);if(!originOK(req))return bad("INVALID_ORIGIN",403);
 const b=await req.json().catch(()=>null),securityId=String(b?.securityId||"").trim(),declaration=String(b?.declaration||"").trim(),reference=String(b?.evidenceReference||"").trim();
 if(!/^[0-9a-f-]{36}$/i.test(securityId)||declaration.length<10||declaration.length>600||reference.length<5||reference.length>160)return bad("INVALID_REQUEST");
 let qty:number,unitPrice:string;
 try{qty=integer(b.qty);unitPrice=money(b.unitPrice??0)}catch{return bad("INVALID_QUANTITY_OR_PRICE")}
 if(qty<1)return bad("INVALID_QUANTITY");
 try{await ensureUnlisted();const c=await database().connect();try{
  await c.query("BEGIN");
  await c.query("SELECT pg_advisory_xact_lock(hashtext($1))",['hfm-inbound:'+u.id]);
  const stock=await c.query("SELECT id,name,code FROM hfm_unlisted_securities WHERE id=$1 AND visibility='PUBLISHED'",[securityId]);
  if(!stock.rowCount){await c.query("ROLLBACK");return bad("SECURITY_NOT_FOUND",404)}
  const pending=await c.query("SELECT security_id FROM hfm_unlisted_inbound_requests WHERE member_id=$1 AND status='PENDING' LIMIT 6",[u.id]);
  if(pending.rows.length>=5){await c.query("ROLLBACK");return bad("TOO_MANY_PENDING_REQUESTS",429)}
  if(pending.rows.some(p=>p.security_id===securityId)){await c.query("ROLLBACK");return bad("ALREADY_PENDING",409)}
  const created=await c.query("INSERT INTO hfm_unlisted_inbound_requests(member_id,security_id,qty,declared_unit_price,declaration,evidence_reference) VALUES($1,$2,$3,$4,$5,$6) RETURNING id",[u.id,securityId,qty,unitPrice,declaration,reference]);
  await c.query("COMMIT");
  const item=stock.rows[0];
  await enqueueAlert(created.rows[0].id,u.id,"종목입고신청","종목: "+item.name+" ("+item.code+")\n신청수량: "+qty.toLocaleString("ko-KR")+"주\n신고 취득단가: "+Number(unitPrice).toLocaleString("ko-KR")+"원\n증빙 참조번호: "+reference+"\n신청 상태: 검토 대기\n관리: https://admin.hfm-kr.com/admin/unlisted/inbound");
  return NextResponse.json({ok:true,status:"PENDING",message:"입고신청이 접수되었습니다. 실제 이전 확인 전에는 보유수량에 반영되지 않습니다."},{status:201});
 }catch(e){await c.query("ROLLBACK").catch(()=>{});throw e}finally{c.release()}}
 catch(e){console.error("UNLISTED_INBOUND_CREATE_ERROR",e instanceof Error?e.message:"ERROR");return bad("INBOUND_CREATE_FAILED",503)}
}
