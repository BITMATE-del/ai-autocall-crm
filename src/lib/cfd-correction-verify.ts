import {cryptoSettlement} from "@/lib/cfd-crypto-settlement";
import {metalSettlement,metalSymbol} from "@/lib/metal-feed";
import {isNasdaqContract,nasdaqSettlement} from "@/lib/massive-nasdaq";
const cryptoSymbols=new Set(["BTCUSDT","ETHUSDT","SOLUSDT","XRPUSDT","BNBUSDT","DOGEUSDT"]);
export type OriginalCFD={id:string;symbol:string;direction:string;amount_krw:string;entry_price:string;exit_price:string|null;result:string|null;payout_krw:string|null;status:string;expires_at:string;created_at?:string;duration_minutes?:number};
export async function verifyCFDOutcome(order:OriginalCFD){
if(!["SETTLED","ACTIVE"].includes(order.status))throw Error("ORDER_NOT_ELIGIBLE");
const expiry=new Date(order.expires_at).getTime();
if(!Number.isFinite(expiry)||expiry>Date.now()-5000)throw Error("EXPIRY_NOT_VERIFIABLE");
const entry=Number(order.entry_price),amount=Number(order.amount_krw);
if(!(entry>0)||!Number.isSafeInteger(amount)||amount<=0||!["UP","DOWN"].includes(order.direction))throw Error("INVALID_STORED_ORDER");
let exit:number,source:string;
if(metalSymbol(order.symbol)){if(Number((order as OriginalCFD & {duration_minutes?:number}).duration_minutes)===30)throw Error("GOLD_SUBMINUTE_FEED_UNAVAILABLE");exit=await metalSettlement(order.symbol,expiry,order.created_at?new Date(order.created_at).getTime():undefined);source="TWELVE_DATA_1MIN";}
else if(isNasdaqContract(order.symbol)){exit=await nasdaqSettlement(order.symbol,expiry);source="MASSIVE_FUTURES_TRADE_EXPIRY";}
else{
 const verified=await cryptoSettlement(order.symbol,expiry,Number(order.duration_minutes||3));
 exit=verified.exit;source=verified.source;
}
if(!Number.isFinite(exit)||exit<=0)throw Error("INVALID_VERIFIED_QUOTE");
const win=order.direction==="UP"?exit>entry:exit<entry;
const result=exit===entry?"DRAW":win?"WIN":"LOSS";
const payout=result==="DRAW"?amount:result==="WIN"?Math.floor(amount*1.95):0;
if(!Number.isSafeInteger(payout))throw Error("INVALID_PAYOUT");
return {result,payout,exit,source,verifiedAt:new Date().toISOString(),expiry:new Date(expiry).toISOString()};
}
