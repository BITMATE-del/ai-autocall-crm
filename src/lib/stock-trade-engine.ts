import {getRestrictions} from "@/lib/member-restrictions";
import {actorFor,permitted} from "@/lib/org-access";
import {ensureStockEventSchema} from "@/lib/stock-event";
import {NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {database,init} from "@/lib/auth";
import {getKrStockQuote} from "@/lib/kr-stock-quote";
import {ensureStockFillTimeCorrectionSchema} from "@/lib/stock-fill-time-correction";
let setup:Promise<void>|undefined;
export async function ensureStockTradeSchema(){if(!setup)setup=(async()=>{await init();await database().query(`CREATE TABLE IF NOT EXISTS km_stock_positions(user_id UUID NOT NULL REFERENCES km_users(id),symbol TEXT NOT NULL,qty BIGINT NOT NULL DEFAULT 0 CHECK(qty>=0),cost_krw BIGINT NOT NULL DEFAULT 0 CHECK(cost_krw>=0),PRIMARY KEY(user_id,symbol))`);await database().query(`CREATE TABLE IF NOT EXISTS km_stock_internal_orders(id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES km_users(id),symbol TEXT NOT NULL,side TEXT NOT NULL CHECK(side IN ('BUY','SELL')),qty BIGINT NOT NULL CHECK(qty>0),price_krw BIGINT NOT NULL CHECK(price_krw>0),gross_krw BIGINT NOT NULL CHECK(gross_krw>0),fee_krw BIGINT NOT NULL DEFAULT 0,quote_source TEXT NOT NULL,quote_at TIMESTAMPTZ NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),status TEXT NOT NULL DEFAULT 'INTERNAL_FILLED')`);await database().query("ALTER TABLE km_stock_internal_orders ADD COLUMN IF NOT EXISTS realized_cost_krw BIGINT");await database().query("ALTER TABLE km_stock_internal_orders ADD COLUMN IF NOT EXISTS realized_pnl_krw BIGINT");await database().query("CREATE INDEX IF NOT EXISTS km_stock_internal_order_user ON km_stock_internal_orders(user_id,created_at DESC)")})().catch(e=>{setup=undefined;throw e});await setup}

let manualSetup:Promise<void>|undefined;
export async function ensureAdminOrderSchema(){
 if(!manualSetup)manualSetup=(async()=>{
 await database().query(`CREATE TABLE IF NOT EXISTS km_admin_stock_orders(
 order_id UUID PRIMARY KEY REFERENCES km_stock_internal_orders(id),
 user_id UUID NOT NULL REFERENCES km_users(id),
 admin_id UUID NOT NULL REFERENCES km_users(id),
 reason TEXT NOT NULL CHECK(char_length(reason) BETWEEN 10 AND 500),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
 )`);
 await database().query("ALTER TABLE km_admin_stock_orders ADD COLUMN IF NOT EXISTS specified_price_krw BIGINT");
 await database().query("ALTER TABLE km_admin_stock_orders ADD COLUMN IF NOT EXISTS specified_fill_at TIMESTAMPTZ");
 await database().query("CREATE INDEX IF NOT EXISTS km_admin_stock_orders_actor ON km_admin_stock_orders(admin_id,created_at DESC)");
 })().catch(e=>{manualSetup=undefined;throw e});await manualSetup;
}

export async function executeStockOrder(req:Request,userId:string,manual?:{adminId:string;reason:string;scope?:{role:"SUB_HQ"|"AGENT";orgId:string}}){const u={id:userId};const origin=req.headers.get("origin"),host=(req.headers.get("x-forwarded-host")||req.headers.get("host")||new URL(req.url).host).split(",")[0].trim();if(origin&&new URL(origin).host!==host)return NextResponse.json({error:"INVALID_ORIGIN"},{status:403});let b:any;try{b=await req.json()}catch{return NextResponse.json({error:"INVALID_BODY"},{status:400})}
const symbol=String(b.symbol||""),side=String(b.side||""),qtyStr=String(b.qty||""),orderId=String(b.clientOrderId||"");if(!/^[A-Z0-9]{6}$/.test(symbol)||!["BUY","SELL"].includes(side)||!/^[1-9]\d{0,5}$/.test(qtyStr)||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId))return NextResponse.json({error:"INVALID_ORDER"},{status:400});
// Price/time overrides are reserved for authorized administrator or partner rescue orders.
const priceInput=b.manualPriceKrw,fillInput=b.manualFillAt;
const maxGross=b.maxGrossKrw;
if(maxGross!==undefined&&(!manual||typeof maxGross!=="number"||!Number.isSafeInteger(maxGross)||maxGross<1||maxGross>10000000000))return NextResponse.json({error:"INVALID_MAX_GROSS"},{status:400});
if(!manual&&(priceInput!==undefined||fillInput!==undefined))return NextResponse.json({error:"CUSTOM_EXECUTION_FORBIDDEN"},{status:403});
const customPrice=priceInput===undefined?null:Number(priceInput);
if(priceInput!==undefined&&(typeof priceInput!=="number"||!Number.isSafeInteger(customPrice)||customPrice!<1||customPrice!>10000000))return NextResponse.json({error:"INVALID_MANUAL_PRICE"},{status:400});
const fillTime=fillInput===undefined?null:typeof fillInput==="string"?new Date(fillInput):new Date(Number.NaN);
if(fillInput!==undefined&&(!fillTime||!Number.isFinite(fillTime.getTime())||typeof fillInput!=="string"||fillTime.toISOString()!==fillInput||fillTime.getTime()<Date.UTC(2020,0,1)||fillTime.getTime()>Date.now()+60000))return NextResponse.json({error:"INVALID_MANUAL_FILL_TIME"},{status:400});
if(process.env.KM_STOCK_INTERNAL_TRADING_ENABLED!=="true")return NextResponse.json({error:"STOCK_TRADING_NOT_CONFIGURED"},{status:503});
// Check the immutable order identifier before requesting another quote. A retry must not double-fill even if the market has since closed.
try{
 await ensureStockTradeSchema();
 if(manual)await ensureAdminOrderSchema();
 const prior=(await database().query("SELECT user_id FROM km_stock_internal_orders WHERE id=$1",[orderId])).rows[0];
 if(prior){
  if(prior.user_id!==u.id)return NextResponse.json({error:"ORDER_ID_CONFLICT"},{status:409});
  if(manual){
   const audited=await database().query("SELECT 1 FROM km_admin_stock_orders WHERE order_id=$1 AND admin_id=$2 AND user_id=$3",[orderId,manual.adminId,u.id]);
   if(!audited.rowCount)return NextResponse.json({error:"ORDER_ID_CONFLICT"},{status:409});
  }
  return NextResponse.json({ok:true,alreadyProcessed:true,id:orderId});
 }
}catch(e){console.error("KM_STOCK_ORDER_IDEMPOTENCY_CHECK_FAILED",e instanceof Error?e.message:String(e));return NextResponse.json({error:"STOCK_SERVICE_UNAVAILABLE"},{status:503})}

let quote:{price:number;provider:string;asOf:string};
if(customPrice!==null){quote={price:customPrice,provider:"ADMIN_SPECIFIED",asOf:new Date().toISOString()}}
else{try{quote=await getKrStockQuote(symbol,true)}catch(e){return NextResponse.json({error:e instanceof Error?e.message:"QUOTE_UNAVAILABLE"},{status:503})}}
const qty=Number(qtyStr),gross=qty*quote.price;
if(!Number.isSafeInteger(gross)||gross>10000000000)return NextResponse.json({error:"ORDER_TOO_LARGE"},{status:400});
if(maxGross!==undefined&&gross>maxGross)return NextResponse.json({error:"PRICE_MOVED_EXCEEDS_BUDGET",message:"시세가 변경되어 지정한 금액이나 비중을 초과합니다. 새 시세로 수량을 다시 확인해 주세요.",priceKrw:quote.price,grossKrw:gross,maxGrossKrw:maxGross},{status:409});
try{await ensureStockTradeSchema();await ensureStockEventSchema();if(manual)await ensureAdminOrderSchema();if(fillTime)await ensureStockFillTimeCorrectionSchema();const restrictions=await getRestrictions(u.id);if(restrictions.stock_trading_blocked)return NextResponse.json({error:"STOCK_TRADING_RESTRICTED",message:"현재 계정의 국내주식 매수·매도 이용이 제한되어 있습니다.",restrictionType:"STOCK"},{status:403});const c=await database().connect();try{await c.query("BEGIN");await c.query("SELECT id FROM km_users WHERE id=$1 FOR UPDATE",[u.id]);if(manual?.scope){
 const live=await actorFor(manual.adminId);
 if(!live?.active||live.role!==manual.scope.role||live.org!==manual.scope.orgId||!(await permitted(live,"STOCK_TRADE_EXECUTION"))){await c.query("ROLLBACK");return NextResponse.json({error:"PERMISSION_DENIED"},{status:403})}
 const attr=await c.query("SELECT agent_id,sub_hq_id FROM km_member_attributions WHERE user_id=$1 FOR SHARE",[u.id]);
 const belongs=live.role==="AGENT"?attr.rows[0]?.agent_id===live.id:attr.rows[0]?.sub_hq_id===live.org;
 if(!belongs){await c.query("ROLLBACK");return NextResponse.json({error:"OUT_OF_SCOPE"},{status:403})}
}
await c.query("INSERT INTO km_krw_wallets(user_id,balance) VALUES($1,0) ON CONFLICT(user_id) DO NOTHING",[u.id]);const existing=await c.query("SELECT id,user_id FROM km_stock_internal_orders WHERE id=$1",[orderId]);if(existing.rowCount){await c.query("ROLLBACK");if(existing.rows[0].user_id!==u.id)return NextResponse.json({error:"ORDER_ID_CONFLICT"},{status:409});if(manual){const audited=await database().query("SELECT order_id FROM km_admin_stock_orders WHERE order_id=$1 AND admin_id=$2 AND user_id=$3",[orderId,manual.adminId,u.id]);if(!audited.rowCount)return NextResponse.json({error:"ORDER_ID_CONFLICT"},{status:409})}return NextResponse.json({ok:true,alreadyProcessed:true,id:orderId})}
const fee=0;let realizedCost:number|null=null;
if(side==="BUY"){const d=await c.query("UPDATE km_krw_wallets SET balance=balance-$2 WHERE user_id=$1 AND balance>=$2 RETURNING balance",[u.id,gross+fee]);if(!d.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"INSUFFICIENT_BALANCE"},{status:409})}await c.query("INSERT INTO km_stock_positions(user_id,symbol,qty,cost_krw) VALUES($1,$2,$3,$4) ON CONFLICT(user_id,symbol) DO UPDATE SET qty=km_stock_positions.qty+EXCLUDED.qty,cost_krw=km_stock_positions.cost_krw+EXCLUDED.cost_krw",[u.id,symbol,qty,gross]);}else{const old=await c.query("SELECT qty,cost_krw FROM km_stock_positions WHERE user_id=$1 AND symbol=$2 FOR UPDATE",[u.id,symbol]);const h=old.rows[0];if(!h||Number(h.qty)<qty){await c.query("ROLLBACK");return NextResponse.json({error:"INSUFFICIENT_SHARES"},{status:409})}const gifts=await c.query("SELECT id,available_qty,unit_cost_krw,granted_at,lockup_days FROM km_stock_event_grants WHERE user_id=$1 AND symbol=$2 AND available_qty>0 ORDER BY granted_at,id FOR UPDATE",[u.id,symbol]);
 const giftAvailable=gifts.rows.reduce((sum:number,g:{available_qty:string})=>sum+Number(g.available_qty),0);
 const lockedGiftQty=gifts.rows.reduce((sum:number,g:{available_qty:string;granted_at:string;lockup_days:number})=>sum+(Date.parse(g.granted_at)+Number(g.lockup_days)*86400000>Date.now()?Number(g.available_qty):0),0);
 const sellableQty=Number(h.qty)-lockedGiftQty;
 if(qty>sellableQty){await c.query("ROLLBACK");return NextResponse.json({error:"STOCK_EVENT_LOCKED",message:"이벤트 지급주식은 설정된 락업기간이 끝나야 판매할 수 있습니다.",lockedQty:lockedGiftQty,sellableQty:Math.max(0,sellableQty)},{status:409})}
 const ordinaryAvailable=Number(h.qty)-giftAvailable;const giftCost=gifts.rows.reduce((sum:number,g:{available_qty:string;unit_cost_krw:string})=>sum+Number(g.available_qty)*Number(g.unit_cost_krw),0);const ordinaryCost=Number(h.cost_krw)-giftCost;if(ordinaryAvailable<0||!Number.isSafeInteger(giftCost)||!Number.isSafeInteger(Number(h.cost_krw)))throw Error("GIFT_POSITION_MISMATCH");const adjustedCost=ordinaryCost<0;
 let giftCostReleased=0;let consumeGift=Math.max(0,qty-ordinaryAvailable);if(consumeGift>giftAvailable)throw Error("GIFT_POSITION_MISMATCH");
 for(const g of gifts.rows){if(consumeGift===0)break;if(Date.parse(g.granted_at)+Number(g.lockup_days)*86400000>Date.now())continue;const take=Math.min(consumeGift,Number(g.available_qty));giftCostReleased+=take*Number(g.unit_cost_krw);await c.query("UPDATE km_stock_event_grants SET available_qty=available_qty-$2 WHERE id=$1",[g.id,take]);await c.query("INSERT INTO km_stock_event_movements(id,grant_id,user_id,symbol,kind,qty_delta,reference_id) VALUES($1,$2,$3,$4,'SELL_CONSUME',$5,$6)",[randomUUID(),g.id,u.id,symbol,-take,orderId]);consumeGift-=take}
 const positionCost=Number(h.cost_krw),positionQty=Number(h.qty);
 const released=qty===positionQty?positionCost:Math.floor(positionCost*qty/positionQty);
 if(!Number.isSafeInteger(released)||released<0||released>positionCost)throw Error("INVALID_AVERAGE_COST_RELEASE");realizedCost=released;
 await c.query("UPDATE km_stock_positions SET qty=qty-$3,cost_krw=cost_krw-$4 WHERE user_id=$1 AND symbol=$2",[u.id,symbol,qty,released]);await c.query("UPDATE km_krw_wallets SET balance=balance+$2 WHERE user_id=$1",[u.id,gross-fee]);}
await c.query("INSERT INTO km_stock_internal_orders(id,user_id,symbol,side,qty,price_krw,gross_krw,fee_krw,quote_source,quote_at,realized_cost_krw,realized_pnl_krw) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",[orderId,u.id,symbol,side,qty,quote.price,gross,fee,quote.provider,quote.asOf,realizedCost,realizedCost===null?null:gross-fee-realizedCost]);await c.query("INSERT INTO km_krw_ledger(id,user_id,kind,delta_krw) VALUES($1,$2,$3,$4)",[randomUUID(),u.id,side==="BUY"?"STOCK_INTERNAL_BUY":"STOCK_INTERNAL_SELL",side==="BUY" ? -(gross+fee):(gross-fee)]);if(manual){
 await c.query("INSERT INTO km_admin_stock_orders(order_id,user_id,admin_id,reason,specified_price_krw,specified_fill_at) VALUES($1,$2,$3,$4,$5,$6)",[orderId,u.id,manual.adminId,manual.reason,customPrice,fillTime?.toISOString()||null]);
 if(fillTime)await c.query("INSERT INTO km_stock_fill_time_corrections(id,order_id,actor_id,corrected_at,reason) VALUES($1,$2,$3,$4,$5)",[randomUUID(),orderId,manual.adminId,fillTime.toISOString(),manual.reason]);
}await c.query("COMMIT");return NextResponse.json({ok:true,mode:"INTERNAL_MARKET_REFERENCE",id:orderId,priceKrw:quote.price,grossKrw:gross,manualExecution:!!manual,priceSource:quote.provider,displayedFillAt:fillTime?.toISOString()||null});}catch(e){await c.query("ROLLBACK");console.error("KM_STOCK_ORDER_TRANSACTION_FAILED",{symbol,side,error:e instanceof Error?e.message:String(e)});return NextResponse.json({error:"SETTLEMENT_FAILED",message:"주식 주문 처리 중 오류가 발생했습니다."},{status:503})}finally{c.release()}}catch{return NextResponse.json({error:"STOCK_SERVICE_UNAVAILABLE"},{status:503})}}

