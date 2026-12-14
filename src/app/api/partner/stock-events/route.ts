import {NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {database,currentUser} from "@/lib/auth";
import {actorFor,memberInScope,permitted} from "@/lib/org-access";
import {ensureStockEventSchema} from "@/lib/stock-event";
export const dynamic="force-dynamic";
const error=(message:string,status=400)=>NextResponse.json({error:message},{status});
async function superAdmin(){const u=await currentUser();if(!u?.id)return null;const a=await actorFor(u.id!);return a?.active&&a.role!=="ADMIN"&&a.org&&await permitted(a,"STOCK_EVENT_GRANT")?u:null}
const originOK=(req:Request)=>{const origin=req.headers.get("origin");const host=(req.headers.get("x-forwarded-host")||req.headers.get("host")||new URL(req.url).host).split(",")[0].trim();try{return !!origin&&new URL(origin).host===host}catch{return false}};
export async function GET(req:Request){
 const u=await superAdmin().catch(()=>null);if(!u)return error("PERMISSION_DENIED",403);
 try{await ensureStockEventSchema();const q=(new URL(req.url).searchParams.get("q")||"").slice(0,80);
 const actor=await actorFor(u.id!);if(!actor?.org)return error("FORBIDDEN",403);
 const [members,grants]=await Promise.all([
 database().query("SELECT id,username,email FROM km_users WHERE EXISTS(SELECT 1 FROM km_member_attributions ma WHERE ma.user_id=km_users.id AND (ma.organization_id=$2 OR ($3='SUB_HQ' AND ma.sub_hq_id=$2))) AND ($1='' OR username ILIKE '%'||$1||'%' OR email ILIKE '%'||$1||'%' OR id::text ILIKE '%'||$1||'%') ORDER BY username LIMIT 70",[q,actor.org,actor.role]),
 database().query("SELECT g.id,g.event_key,g.event_name,g.symbol,g.granted_qty,g.available_qty,g.asset_type,g.notify_member,g.unit_cost_krw,g.lockup_days,g.granted_at,g.user_id,u.username,(SELECT m.created_at FROM km_stock_event_movements m WHERE m.grant_id=g.id AND m.kind='REVERSAL' ORDER BY m.created_at DESC LIMIT 1) AS reversed_at FROM km_stock_event_grants g JOIN km_users u ON u.id=g.user_id WHERE EXISTS(SELECT 1 FROM km_member_attributions ma WHERE ma.user_id=g.user_id AND (ma.organization_id=$1 OR ($2='SUB_HQ' AND ma.sub_hq_id=$1))) ORDER BY g.granted_at DESC LIMIT 100",[actor.org,actor.role])]);
 return NextResponse.json({members:members.rows,grants:grants.rows},{headers:{"Cache-Control":"no-store"}})
 }catch(e){console.error("STOCK_EVENT_LIST_FAILED",e);return error("EVENT_LIST_UNAVAILABLE",503)}
}
export async function POST(req:Request){
 const admin=await superAdmin().catch(()=>null);if(!admin)return error("PERMISSION_DENIED",403);
 if(!originOK(req))return error("INVALID_ORIGIN",403);
 const body=await req.json().catch(()=>null),symbol=String(body?.symbol||"").trim().toUpperCase(),eventKey=String(body?.eventKey||"").trim(),eventName=String(body?.eventName||"").trim(),qtyText=String(body?.qty||""),unitCostText=String(body?.unitCostKrw||""),notifyMember=body?.notifyMember!==false,notificationTitle=String(body?.notificationTitle||"").trim(),notificationBody=String(body?.notificationBody||"").trim(),users=body?.userIds,lockupDaysText=String(body?.lockupDays??21);
 if(!/^[A-Z0-9]{6}$/.test(symbol)||!/^.{3,100}$/.test(eventKey)||eventName.length<2||eventName.length>120||!/^[1-9]\d{0,5}$/.test(qtyText)||!/^(0|[1-9]\d{0,9})$/.test(unitCostText)||!Array.isArray(users)||users.length<1||users.length>100||users.some((id:unknown)=>typeof id!=="string"||!/^[0-9a-f-]{36}$/i.test(id))||new Set(users).size!==users.length)return error("INVALID_EVENT_REQUEST",400);
 if(!/^(0|[1-9]\d{0,3})$/.test(lockupDaysText)||Number(lockupDaysText)>3650)return error("INVALID_LOCKUP_DAYS",400);
 const lockupDays=Number(lockupDaysText);
 const actor=await actorFor(admin.id!);if(!actor)return error("FORBIDDEN",403);for(const id of users){if(!(await memberInScope(actor,id)))return error("OUT_OF_SCOPE",403)}
 if(notificationTitle.length>80||notificationBody.length>600||(notifyMember&&((notificationTitle.length>0&&notificationTitle.length<2)||(notificationBody.length>0&&notificationBody.length<2))))return error("INVALID_NOTIFICATION_TEXT",400);
 const qty=Number(qtyText),unitCost=Number(unitCostText),totalCost=qty*unitCost;if(!Number.isSafeInteger(totalCost)||totalCost>100000000000)return error("INVALID_EVENT_COST",400);const results:{userId:string;status:string;grantId?:string}[]=[];
 try{await ensureStockEventSchema();
 for(const userId of users){const c=await database().connect();try{
 await c.query("BEGIN");await c.query("SELECT id FROM km_users WHERE id=$1 FOR UPDATE",[userId]);
 const prior=await c.query("SELECT id FROM km_stock_event_grants WHERE event_key=$1 AND user_id=$2 AND symbol=$3",[eventKey,userId,symbol]);
 if(prior.rowCount){await c.query("ROLLBACK");results.push({userId,status:"ALREADY_GRANTED"});continue}
 const grantId=randomUUID();
 await c.query("INSERT INTO km_stock_event_grants(id,event_key,event_name,user_id,symbol,granted_qty,available_qty,granted_by,notify_member,unit_cost_krw,notification_title,notification_body,lockup_days) VALUES($1,$2,$3,$4,$5,$6,$6,$7,$8,$9,$10,$11,$12)",[grantId,eventKey,eventName,userId,symbol,qty,admin.id,notifyMember,unitCost,notifyMember?notificationTitle||null:null,notifyMember?notificationBody||null:null,lockupDays]);
 await c.query("INSERT INTO km_stock_positions(user_id,symbol,qty,cost_krw) VALUES($1,$2,$3,$4) ON CONFLICT(user_id,symbol) DO UPDATE SET qty=km_stock_positions.qty+EXCLUDED.qty,cost_krw=km_stock_positions.cost_krw+EXCLUDED.cost_krw",[userId,symbol,qty,totalCost]);
 await c.query("INSERT INTO km_stock_event_movements(id,grant_id,user_id,symbol,kind,qty_delta,actor_id) VALUES($1,$2,$3,$4,'GRANT',$5,$6)",[randomUUID(),grantId,userId,symbol,qty,admin.id]);
 await c.query("COMMIT");results.push({userId,status:"GRANTED",grantId});
 }catch(e){await c.query("ROLLBACK").catch(()=>{});results.push({userId,status:"FAILED"});console.error("STOCK_EVENT_GRANT_FAILED",e)}finally{c.release()}}
 return NextResponse.json({ok:results.some(r=>r.status==="GRANTED"),assetType:"SIMULATED_STOCK",results,success:results.filter(r=>r.status==="GRANTED").length,failed:results.filter(r=>r.status!=="GRANTED").length});
 }catch(e){console.error("STOCK_EVENT_FAILED",e);return error("EVENT_UNAVAILABLE",503)}
}
export async function DELETE(req:Request){
 const admin=await superAdmin().catch(()=>null);if(!admin)return error("PERMISSION_DENIED",403);
 if(!originOK(req))return error("INVALID_ORIGIN",403);
 const b=await req.json().catch(()=>null),id=String(b?.grantId||"");if(!/^[0-9a-f-]{36}$/i.test(id))return error("INVALID_GRANT_ID");
 const actor=await actorFor(admin.id!);if(!actor)return error("FORBIDDEN",403);
 try{await ensureStockEventSchema();const c=await database().connect();try{
 await c.query("BEGIN");
 const g=(await c.query("SELECT * FROM km_stock_event_grants WHERE id=$1 FOR UPDATE",[id])).rows[0];
 if(!g){await c.query("ROLLBACK");return error("GRANT_NOT_FOUND",404)}
 if(!(await memberInScope(actor,g.user_id))){await c.query("ROLLBACK");return error("OUT_OF_SCOPE",403)}
 const already=await c.query("SELECT id FROM km_stock_event_movements WHERE grant_id=$1 AND kind='REVERSAL'",[id]);
 if(already.rowCount){await c.query("ROLLBACK");return error("ALREADY_REVERSED",409)}
 if(Number(g.available_qty)!==Number(g.granted_qty)){await c.query("ROLLBACK");return error("EVENT_SHARES_ALREADY_USED_REVIEW_REQUIRED",409)}
 // An average-cost edit is not proof that the granted shares were sold.
 // Quantity edits are only safe to reverse if the current position matches the
 // full documented trade + grant ledger. Never remove unrelated purchased shares.
 const auditExists=await c.query("SELECT to_regclass('public.km_stock_position_correction_audit') IS NOT NULL AS present");
 const hasAudit=Boolean(auditExists.rows[0]?.present);
 let quantityEdited=false;
 if(hasAudit){
  const edits=await c.query("SELECT field FROM km_stock_position_correction_audit WHERE user_id=$1 AND symbol=$2 AND created_at >= $3 ORDER BY created_at DESC LIMIT 100",[g.user_id,g.symbol,g.granted_at]);
  quantityEdited=edits.rows.some((r:{field:string})=>r.field==="QTY");
 }

 const grantQty=Number(g.granted_qty),grantCost=grantQty*Number(g.unit_cost_krw);
 const position=await c.query("SELECT qty,cost_krw FROM km_stock_positions WHERE user_id=$1 AND symbol=$2 FOR UPDATE",[g.user_id,g.symbol]);
 const current=position.rows[0];const oldQty=Number(current?.qty),oldCost=Number(current?.cost_krw);
 if(!current||!Number.isSafeInteger(grantQty)||!Number.isSafeInteger(grantCost)||oldQty<grantQty){
  await c.query("ROLLBACK");return error("INSUFFICIENT_SHARES_FOR_REVERSAL",409);
 }
 if(!Number.isSafeInteger(oldCost)||oldCost<grantCost){
  await c.query("ROLLBACK");return error("EVENT_COST_BASIS_REVIEW_REQUIRED",409);
 }
 if(quantityEdited){
  // A qty adjustment can be just reconciliation of existing stock orders.
  // Confirm it did not fabricate free shares before removing the event grant.
  const fills=await c.query("SELECT side,qty,status FROM km_stock_internal_orders WHERE user_id=$1 AND symbol=$2 FOR SHARE",[g.user_id,g.symbol]);
  let expectedQty=0;
  for(const fill of fills.rows){
   if(fill.status!=="INTERNAL_FILLED"||!(fill.side==="BUY"||fill.side==="SELL")){await c.query("ROLLBACK");return error("EVENT_POSITION_ADJUSTED_MANUAL_REVIEW_REQUIRED",409)}
   expectedQty+=(fill.side==="BUY"?1:-1)*Number(fill.qty);
  }
  const grants=await c.query("SELECT gr.id,gr.granted_qty,EXISTS(SELECT 1 FROM km_stock_event_movements m WHERE m.grant_id=gr.id AND m.kind='REVERSAL') AS reversed FROM km_stock_event_grants gr WHERE gr.user_id=$1 AND gr.symbol=$2 FOR SHARE",[g.user_id,g.symbol]);
  for(const grant of grants.rows)if(!grant.reversed)expectedQty+=Number(grant.granted_qty);
  if(!Number.isSafeInteger(expectedQty)||expectedQty!==oldQty){
   await c.query("ROLLBACK");return error("EVENT_POSITION_LEDGER_REVIEW_REQUIRED",409);
  }
 }
 const remainingQty=oldQty-grantQty,remainingCost=oldCost-grantCost;
 const p=await c.query("UPDATE km_stock_positions SET qty=$3,cost_krw=$4 WHERE user_id=$1 AND symbol=$2 AND qty=$5 AND cost_krw=$6 RETURNING qty,cost_krw",[g.user_id,g.symbol,remainingQty,remainingCost,oldQty,oldCost]);
 if(!p.rowCount){await c.query("ROLLBACK");return error("POSITION_CHANGED_RETRY",409)}
 const marked=await c.query("UPDATE km_stock_event_grants SET available_qty=0 WHERE id=$1 AND available_qty=granted_qty RETURNING id",[id]);
 if(!marked.rowCount){await c.query("ROLLBACK");return error("GRANT_CHANGED_RETRY",409)}

 await c.query("INSERT INTO km_stock_event_movements(id,grant_id,user_id,symbol,kind,qty_delta,actor_id) VALUES($1,$2,$3,$4,'REVERSAL',$5,$6)",[randomUUID(),id,g.user_id,g.symbol,-Number(g.granted_qty),admin.id]);
 await c.query("COMMIT");return NextResponse.json({ok:true,status:"REVERSED",reversedQty:grantQty,symbol:g.symbol,remainingQty,remainingCostKrw:remainingCost},{headers:{"Cache-Control":"no-store"}});
 }catch(e){await c.query("ROLLBACK").catch(()=>{});throw e}finally{c.release()}}
 catch(e){console.error("STOCK_EVENT_REVERSAL_FAILED",e);return error("REVERSAL_UNAVAILABLE",503)}
}
