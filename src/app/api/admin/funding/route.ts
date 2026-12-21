import {ensureFundingVisibility} from "@/lib/funding-visibility";
import {snapshotDeposit} from "@/lib/deposit-share";
import {NextResponse} from "next/server";import {currentUser,database,init,isAdmin} from "@/lib/auth";import {randomUUID} from "node:crypto";import {ensureHFMCoreSchema} from "@/lib/hfm-core-schema";export const dynamic="force-dynamic";
async function admin(){const u=await currentUser();return u?.id&&await isAdmin(u.id)?u:null}
export async function GET(req:Request){const u=await admin();if(!u)return NextResponse.json({error:"FORBIDDEN"},{status:403});try{
 await ensureHFMCoreSchema();await ensureFundingVisibility();
 const role=await database().query("SELECT role FROM km_admin_roles WHERE user_id=$1",[u.id]);
 const canManageHistory=role.rows[0]?.role==="SUPER_ADMIN";
 const showHidden=canManageHistory&&new URL(req.url).searchParams.get("hidden")==="true";
 const r=await database().query(`SELECT f.id,f.kind,f.amount_krw,f.status,f.created_at,f.reviewed_at,f.admin_note,u.username,p.legal_name,
 COALESCE(v.hidden,FALSE) AS hidden,v.reason AS hide_reason,v.changed_at AS visibility_changed_at
 FROM km_funding_requests f JOIN km_users u ON u.id=f.user_id
 LEFT JOIN km_member_profiles p ON p.user_id=u.id
 LEFT JOIN km_funding_admin_visibility v ON v.request_id=f.id
 WHERE ($1::boolean OR COALESCE(v.hidden,FALSE)=FALSE)
 ORDER BY CASE f.status WHEN 'PENDING' THEN 0 ELSE 1 END,f.created_at DESC LIMIT 300`,[showHidden]);
 return NextResponse.json({requests:r.rows,canManageHistory},{headers:{"Cache-Control":"no-store, private"}});
 }catch(e){console.error("ADMIN_FUNDING_LIST_FAILED",e instanceof Error?e.message:"UNKNOWN");return NextResponse.json({error:"REQUESTS_UNAVAILABLE"},{status:503})}}
export async function POST(req:Request){const u=await admin();if(!u)return NextResponse.json({error:"FORBIDDEN"},{status:403});try{const origin=req.headers.get("origin");const host=(req.headers.get("x-forwarded-host")||req.headers.get("host")||new URL(req.url).host).split(",")[0].trim();if(origin&&new URL(origin).host!==host)return NextResponse.json({error:"INVALID_ORIGIN"},{status:403});const b=await req.json();const id=String(b.id||""),decision=String(b.decision||""),note=String(b.note||"").trim();if(!/^[\da-f-]{36}$/i.test(id)||!["APPROVED","REJECTED"].includes(decision)||note.length>500)return NextResponse.json({error:"INVALID_REQUEST"},{status:400});await ensureHFMCoreSchema();const c=await database().connect();try{await c.query("BEGIN");const r=await c.query("SELECT * FROM km_funding_requests WHERE id=$1 FOR UPDATE",[id]);const item=r.rows[0];if(!item||item.status!=="PENDING"){await c.query("ROLLBACK");return NextResponse.json({error:"NOT_PENDING"},{status:409})}if(decision==="APPROVED"){if(item.kind==="DEPOSIT"){await c.query("INSERT INTO km_krw_wallets(user_id,balance) VALUES($1,0) ON CONFLICT DO NOTHING",[item.user_id]);await c.query("UPDATE km_krw_wallets SET balance=balance+$2,updated_at=NOW() WHERE user_id=$1",[item.user_id,item.amount_krw])}else{const debit=await c.query("UPDATE km_krw_wallets SET balance=balance-$2,updated_at=NOW() WHERE user_id=$1 AND balance>=$2 RETURNING balance",[item.user_id,item.amount_krw]);if(!debit.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"INSUFFICIENT_BALANCE"},{status:409})}}if(item.kind==="DEPOSIT"){const snapshot=await snapshotDeposit(c,{kind:"KRW",sourceId:item.id,memberId:item.user_id,amount:Number(item.amount_krw),confirmedAt:new Date(),asset:"KRW",originalAmount:String(item.amount_krw),exchangeRate:"1"});if(!snapshot.recorded)console.info("DEPOSIT_SHARE_NOT_ALLOCATED",snapshot.reason)}await c.query("INSERT INTO km_krw_ledger(id,user_id,kind,delta_krw) VALUES($1,$2,$3,$4)",[randomUUID(),item.user_id,item.kind==="DEPOSIT"?"MANUAL_DEPOSIT":"MANUAL_WITHDRAW",item.kind==="DEPOSIT"?item.amount_krw:-item.amount_krw])}await c.query("UPDATE km_funding_requests SET status=$2,reviewed_at=NOW(),reviewed_by=$3,admin_note=$4 WHERE id=$1",[id,decision,u.id,note||null]);await c.query("COMMIT");return NextResponse.json({ok:true})}catch(e){await c.query("ROLLBACK");throw e}finally{c.release()}}catch{return NextResponse.json({error:"APPROVAL_FAILED"},{status:503})}}

export async function PATCH(req:Request){
 const u=await admin();if(!u)return NextResponse.json({error:"FORBIDDEN"},{status:403});
 const origin=req.headers.get("origin"),host=(req.headers.get("x-forwarded-host")||req.headers.get("host")||new URL(req.url).host).split(",")[0].trim();
 try{if(!origin||new URL(origin).host!==host)return NextResponse.json({error:"INVALID_ORIGIN"},{status:403})}catch{return NextResponse.json({error:"INVALID_ORIGIN"},{status:403})}
 const role=await database().query("SELECT role FROM km_admin_roles WHERE user_id=$1",[u.id]).catch(()=>({rows:[]}));
 if(role.rows[0]?.role!=="SUPER_ADMIN")return NextResponse.json({error:"HEADQUARTERS_ONLY"},{status:403});
 const b=await req.json().catch(()=>null),id=String(b?.id||""),hidden=b?.hidden,reason=String(b?.reason||"").trim();
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||typeof hidden!=="boolean"||reason.length<5||reason.length>300)return NextResponse.json({error:"INVALID_INPUT"},{status:400});
 try{
  await ensureFundingVisibility();
  const client=await database().connect();
  try{
   await client.query("BEGIN");
   const found=await client.query("SELECT id,status FROM km_funding_requests WHERE id=$1 FOR UPDATE",[id]);
   if(!found.rowCount){await client.query("ROLLBACK");return NextResponse.json({error:"NOT_FOUND"},{status:404})}
   if(found.rows[0].status==="PENDING"){await client.query("ROLLBACK");return NextResponse.json({error:"PENDING_CANNOT_BE_HIDDEN"},{status:409})}
   const existing=await client.query("SELECT hidden FROM km_funding_admin_visibility WHERE request_id=$1 FOR UPDATE",[id]);
   if(Boolean(existing.rows[0]?.hidden)===hidden){await client.query("ROLLBACK");return NextResponse.json({ok:true,unchanged:true})}
   await client.query(`INSERT INTO km_funding_admin_visibility(request_id,hidden,changed_by,reason,changed_at) VALUES($1,$2,$3,$4,NOW())
   ON CONFLICT(request_id) DO UPDATE SET hidden=EXCLUDED.hidden,changed_by=EXCLUDED.changed_by,reason=EXCLUDED.reason,changed_at=NOW()`,[id,hidden,u.id,reason]);
   await client.query("INSERT INTO km_funding_admin_visibility_audit(request_id,actor_id,action,reason) VALUES($1,$2,$3,$4)",[id,u.id,hidden?"HIDE":"RESTORE",reason]);
   await client.query("COMMIT");
   return NextResponse.json({ok:true,hidden});
  }catch(e){await client.query("ROLLBACK");throw e}finally{client.release()}
 }catch(e){console.error("ADMIN_FUNDING_VISIBILITY_FAILED",e instanceof Error?e.message:"UNKNOWN");return NextResponse.json({error:"VISIBILITY_UPDATE_FAILED"},{status:503})}
}
