import {NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {currentUser,database} from "@/lib/auth";
import {actorFor,permitted,memberInScope} from "@/lib/org-access";
import {ensureStockFillTimeCorrectionSchema} from "@/lib/stock-fill-time-correction";
export const dynamic="force-dynamic";
const fail=(error:string,status=400)=>NextResponse.json({error},{status});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function authorizedPartner(){const user=await currentUser();if(!user?.id)return null;const actor=await actorFor(user.id);if(!actor?.active||actor.role==="ADMIN"||!actor.org||!(await permitted(actor,"STOCK_FILL_TIME_CORRECTION")))return null;return {user,actor}}
export async function GET(req:Request){
 const authorized=await authorizedPartner().catch(()=>null);if(!authorized)return fail("PERMISSION_DENIED",403);
 const q=(new URL(req.url).searchParams.get("q")||"").trim().slice(0,80);
 try{
  await ensureStockFillTimeCorrectionSchema();
  const result=await database().query(`SELECT o.id,o.user_id,u.username,o.symbol,o.side,o.qty,o.price_krw,o.gross_krw,o.status,
   o.created_at AS original_at,COALESCE(c.corrected_at,o.created_at) AS displayed_at,
   c.corrected_at,c.reason AS correction_reason,c.created_at AS correction_recorded_at,c.actor_id
   FROM km_stock_internal_orders o JOIN km_users u ON u.id=o.user_id
   LEFT JOIN LATERAL(SELECT corrected_at,reason,created_at,actor_id FROM km_stock_fill_time_corrections WHERE order_id=o.id ORDER BY created_at DESC,id DESC LIMIT 1)c ON TRUE
   WHERE EXISTS(SELECT 1 FROM km_member_attributions ma WHERE ma.user_id=o.user_id AND (ma.organization_id=$2 OR ($3='SUB_HQ' AND ma.sub_hq_id=$2)))
   AND ($1='' OR u.username ILIKE '%'||$1||'%' OR o.symbol ILIKE '%'||$1||'%' OR o.id::text=$1)
   ORDER BY o.created_at DESC LIMIT 100`,[q,authorized.actor.org,authorized.actor.role]);
  return NextResponse.json({orders:result.rows},{headers:{"Cache-Control":"no-store"}});
 }catch(e){console.error("STOCK_TIME_CORRECTION_LIST_FAILED",e instanceof Error?e.message:String(e));return fail("STOCK_TIME_LIST_UNAVAILABLE",503)}
}
export async function POST(req:Request){
 const authorized=await authorizedPartner().catch(()=>null);if(!authorized)return fail("PERMISSION_DENIED",403);
 const origin=req.headers.get("origin"),host=(req.headers.get("x-forwarded-host")||req.headers.get("host")||new URL(req.url).host).split(",")[0].trim();
 try{if(!origin||new URL(origin).host!==host)return fail("INVALID_ORIGIN",403)}catch{return fail("INVALID_ORIGIN",403)}
 const body=await req.json().catch(()=>null),orderId=String(body?.orderId||""),reason=String(body?.reason||"").trim(),time=String(body?.correctedAt||"");
 if(!uuid.test(orderId)||reason.length<10||reason.length>500||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(time))return fail("INVALID_INPUT",400);
 const date=new Date(time);
 if(!Number.isFinite(date.getTime())||date.toISOString()!==time||date.getTime()<Date.UTC(2020,0,1)||date.getTime()>Date.now()+60000)return fail("INVALID_CORRECTION_TIME",400);
 try{
  await ensureStockFillTimeCorrectionSchema();
  const c=await database().connect();
  try{
   await c.query("BEGIN");
   const order=(await c.query("SELECT id,side,user_id,created_at FROM km_stock_internal_orders WHERE id=$1 FOR SHARE",[orderId])).rows[0];
   if(!order){await c.query("ROLLBACK");return fail("ORDER_NOT_FOUND",404)}
   // Scope is checked under a shared row lock; moving a member to another organization cannot bypass this check.
   const scoped=await c.query("SELECT 1 FROM km_member_attributions WHERE user_id=$1 AND (organization_id=$2 OR ($3='SUB_HQ' AND sub_hq_id=$2)) FOR SHARE",[order.user_id,authorized.actor.org,authorized.actor.role]);
   if(!scoped.rowCount||!(await memberInScope(authorized.actor,order.user_id))){await c.query("ROLLBACK");return fail("OUT_OF_SCOPE",403)}
   if(!["BUY","SELL"].includes(order.side)){await c.query("ROLLBACK");return fail("INVALID_ORDER_SIDE",400)}
   await c.query("INSERT INTO km_stock_fill_time_corrections(id,order_id,actor_id,corrected_at,reason) VALUES($1,$2,$3,$4,$5)",[randomUUID(),orderId,authorized.user.id,time,reason]);
   await c.query("COMMIT");
   return NextResponse.json({ok:true,orderId,correctedAt:time},{headers:{"Cache-Control":"no-store"}});
  }catch(e){await c.query("ROLLBACK").catch(()=>{});throw e}finally{c.release()}
 }catch(e){console.error("STOCK_TIME_CORRECTION_FAILED",e instanceof Error?e.message:String(e));return fail("CORRECTION_FAILED",503)}
}
