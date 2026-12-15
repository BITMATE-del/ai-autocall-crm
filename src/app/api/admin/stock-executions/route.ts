import {NextResponse} from "next/server";
import {currentUser,database,isAdmin} from "@/lib/auth";
import {ensureSignupApprovalSchema} from "@/lib/signup-approval";
import {ensureStockTradeSchema,ensureAdminOrderSchema,executeStockOrder} from "@/lib/stock-trade-engine";
import {getKrStockQuote} from "@/lib/kr-stock-quote";
import {ensureStockEventSchema} from "@/lib/stock-event";
export const dynamic="force-dynamic";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail=(error:string,status=400)=>NextResponse.json({error},{status});
async function headquarters(){const u=await currentUser();if(!u?.id||!(await isAdmin(u.id)))return null;const role=await database().query("SELECT role FROM km_admin_roles WHERE user_id=$1",[u.id]);return role.rows[0]?.role==="SUPER_ADMIN"?{...u,id:u.id}:null}
function validOrigin(req:Request){const origin=req.headers.get("origin"),host=(req.headers.get("x-forwarded-host")||req.headers.get("host")||new URL(req.url).host).split(",")[0].trim();try{return !!origin&&new URL(origin).host===host}catch{return false}}
export async function GET(req:Request){
 const admin=await headquarters().catch(()=>null);if(!admin)return fail("HEADQUARTERS_ONLY",403);
 try{
  await ensureStockTradeSchema();await ensureStockEventSchema();await ensureAdminOrderSchema();
  const search=(new URL(req.url).searchParams.get("q")||"").trim().slice(0,80);
  const symbol=(new URL(req.url).searchParams.get("symbol")||"").trim();
  const [members,history]=await Promise.all([
   database().query(`SELECT u.id,u.username,p.legal_name,COALESCE(w.balance,0) AS balance
    FROM km_users u LEFT JOIN km_member_profiles p ON p.user_id=u.id
    LEFT JOIN km_krw_wallets w ON w.user_id=u.id
    WHERE NOT EXISTS(SELECT 1 FROM km_admin_roles ar WHERE ar.user_id=u.id)
    AND NOT EXISTS(SELECT 1 FROM km_organization_members om WHERE om.user_id=u.id AND om.status='ACTIVE')
    AND ($1='' OR u.username ILIKE '%'||$1||'%' OR p.legal_name ILIKE '%'||$1||'%' OR u.id::text=$1)
    ORDER BY u.created_at DESC LIMIT 70`,[search]),
   database().query(`SELECT o.id,o.user_id,u.username,p.legal_name,o.symbol,o.side,o.qty,o.price_krw,o.gross_krw,o.created_at,
    a.specified_price_krw,a.specified_fill_at,COALESCE(a.specified_fill_at,o.created_at) AS displayed_fill_at,
    a.reason,a.admin_id,au.username AS admin_username
    FROM km_admin_stock_orders a JOIN km_stock_internal_orders o ON o.id=a.order_id
    JOIN km_users u ON u.id=a.user_id LEFT JOIN km_member_profiles p ON p.user_id=u.id
    JOIN km_users au ON au.id=a.admin_id ORDER BY a.created_at DESC LIMIT 40`)
  ]);
  const ids=members.rows.map((x:{id:string})=>x.id);
  const positions=ids.length&&/^[A-Z0-9]{6}$/.test(symbol)?await database().query(`SELECT p.user_id,p.qty,p.cost_krw,
   COALESCE((SELECT SUM(g.available_qty) FROM km_stock_event_grants g WHERE g.user_id=p.user_id AND g.symbol=p.symbol AND g.available_qty>0 AND g.granted_at+g.lockup_days*INTERVAL '1 day'>NOW()),0)::bigint AS locked_qty
   FROM km_stock_positions p WHERE p.user_id=ANY($1::uuid[]) AND p.symbol=$2`,[ids,symbol]):{rows:[]};
  const holdings=new Map<string,{user_id:string;qty:string;cost_krw:string;locked_qty:string}>(positions.rows.map((x:{user_id:string;qty:string;cost_krw:string;locked_qty:string})=>[x.user_id,x] as const));
  let quote:null|{price:number;asOf:string;marketStatus:string;provider:string}=null;
  let quoteError:null|string=null;
  if(/^[A-Z0-9]{6}$/.test(symbol)){try{const q=await getKrStockQuote(symbol,false);quote={price:q.price,asOf:q.asOf,marketStatus:q.marketStatus,provider:q.provider}}catch(e){quoteError=e instanceof Error?e.message:"QUOTE_UNAVAILABLE"}}
  return NextResponse.json({members:members.rows.map((m:{id:string})=>({...m,holding:holdings.get(m.id)||null})),history:history.rows,quote,quoteError,enabled:process.env.KM_STOCK_INTERNAL_TRADING_ENABLED==="true"},{headers:{"Cache-Control":"no-store, private"}});
 }catch(e){console.error("ADMIN_STOCK_EXECUTION_LIST_FAILED",e instanceof Error?e.message:String(e));return fail("ADMIN_STOCK_EXECUTION_UNAVAILABLE",503)}
}
export async function POST(req:Request){
 const admin=await headquarters().catch(()=>null);if(!admin)return fail("HEADQUARTERS_ONLY",403);
 if(!validOrigin(req))return fail("INVALID_ORIGIN",403);
 const tradeRequest=req.clone();
 const b=await req.json().catch(()=>null);
 const memberId=String(b?.userId||""),reason=String(b?.reason||"").trim();
 const chosenPrice=b?.manualPriceKrw,chosenTime=b?.manualFillAt;
 if(chosenPrice!==undefined&&(typeof chosenPrice!=="number"||!Number.isSafeInteger(chosenPrice)||chosenPrice<1||chosenPrice>10000000))return fail("INVALID_MANUAL_PRICE");
 if(chosenTime!==undefined&&(typeof chosenTime!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(chosenTime)||!Number.isFinite(Date.parse(chosenTime))||new Date(chosenTime).toISOString()!==chosenTime||Date.parse(chosenTime)<Date.UTC(2020,0,1)||Date.parse(chosenTime)>Date.now()+60000))return fail("INVALID_MANUAL_FILL_TIME");
 if(!uuid.test(memberId)||!uuid.test(String(b?.clientOrderId||""))||!/^[A-Z0-9]{6}$/.test(String(b?.symbol||""))||!["BUY","SELL"].includes(b?.side)||!/^[1-9]\d{0,5}$/.test(String(b?.qty||""))||reason.length<10||reason.length>500||memberId===admin.id)return fail("INVALID_REQUEST",400);
 try{
  await ensureSignupApprovalSchema();
  const candidate=(await database().query(`SELECT u.id,ap.status AS approval
   FROM km_users u LEFT JOIN km_signup_approvals ap ON ap.user_id=u.id
   WHERE u.id=$1 AND NOT EXISTS(SELECT 1 FROM km_admin_roles a WHERE a.user_id=u.id)
   AND NOT EXISTS(SELECT 1 FROM km_organization_members m WHERE m.user_id=u.id AND m.status='ACTIVE')`,[memberId])).rows[0];
  if(!candidate)return fail("MEMBER_NOT_FOUND_OR_STAFF",404);
  if(candidate.approval&&candidate.approval!=="APPROVED")return fail("MEMBER_NOT_APPROVED",409);
  return executeStockOrder(tradeRequest,memberId,{adminId:admin.id,reason});
 }catch(e){console.error("ADMIN_STOCK_EXECUTION_FAILED",e instanceof Error?e.message:String(e));return fail("ADMIN_STOCK_EXECUTION_UNAVAILABLE",503)}
}
