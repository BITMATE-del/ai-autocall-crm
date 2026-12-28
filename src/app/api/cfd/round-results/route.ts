import {NextResponse} from "next/server";
import {database} from "@/lib/auth";
import {getCfdRound,type RoundDuration} from "@/lib/cfd-round";
import {ensureCFDActiveOverrides} from "@/lib/cfd-active-overrides";
import {metalCandles} from "@/lib/metal-feed";
import {nasdaqCandles} from "@/lib/massive-nasdaq";
export const dynamic="force-dynamic";
type Candle={time:number;open:number;close:number};
type Outcome="UP"|"DOWN"|"VOID";
const supported=new Set([...["BTCUSDT","ETHUSDT","SOLUSDT","XRPUSDT","BNBUSDT","DOGEUSDT"],"XAUUSD"]);
function asOutcome(open:number,close:number):Outcome|null{
 if(!(Number.isFinite(open)&&Number.isFinite(close)&&open>0&&close>0))return null;
 return close>open?"UP":close<open?"DOWN":"VOID";
}
async function marketRounds(symbol:string,duration:RoundDuration):Promise<Map<number,Outcome>>{
 const rounds=new Map<number,Outcome>();
 if(supported.has(symbol)&&symbol.endsWith("USDT")){
  const url=new URL("https://data-api.binance.vision/api/v3/klines");
  url.searchParams.set("symbol",symbol);url.searchParams.set("interval",duration+"m");url.searchParams.set("limit","65");
  const response=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(8500)});
  if(!response.ok)throw Error("BTC_HISTORY_UNAVAILABLE");
  const bars=await response.json();
  if(!Array.isArray(bars))throw Error("BTC_HISTORY_INVALID");
  for(const b of bars){
   const at=Number(b[0]),outcome=asOutcome(Number(b[1]),Number(b[4]));
   if(outcome)rounds.set(at+duration*60000,outcome);
  }
 }else if(symbol==="NQ"){
  const data=await nasdaqCandles(duration+"m",false);
  const bars=(data.candles||[]) as Candle[];
  for(const b of bars){
   const outcome=asOutcome(Number(b.open),Number(b.close));
   if(outcome)rounds.set(Number(b.time)*1000+duration*60000,outcome);
  }
 }else{
  const now=Date.now();
  const bars=await metalCandles("XAUUSD",now-300*60000,now);
  const price=new Map(bars.map(b=>[b.at,b.close]));
  for(let i=0;i<50;i++){
   const expiry=getCfdRound(now-i*duration*60000-1,duration).startsAt;
   const first=price.get(expiry),last=price.get(expiry+duration*60000-60000);
   const outcome=asOutcome(Number(first),Number(last));
   if(outcome)rounds.set(expiry+duration*60000,outcome);
  }
 }
 return rounds;
}
export async function GET(req:Request){
 const u=new URL(req.url);
 const symbol=(u.searchParams.get("symbol")||"BTCUSDT").toUpperCase();
 const duration=Number(u.searchParams.get("duration")||3);
 if(!supported.has(symbol)||![3,5].includes(duration))return NextResponse.json({error:"INVALID_ROUND_REQUEST"},{status:400});
 const period=duration as RoundDuration,now=Date.now(),latest=getCfdRound(now,period);
 const ends=Array.from({length:50},(_,i)=>latest.startsAt-i*period*60000).filter(t=>t<=now-5000);
 const earliest=new Date(ends[ends.length-1]),latestEnd=new Date(ends[0]);
 try{
  await ensureCFDActiveOverrides();
  const [query,market]=await Promise.all([
   database().query("SELECT symbol,expires_at,outcome FROM km_cfd_round_overrides WHERE symbol=$1 AND duration_minutes=$2 AND expires_at BETWEEN $3 AND $4",[symbol,period,earliest,latestEnd]),
   marketRounds(symbol,period).catch(e=>{console.warn("CFD_ROUND_RESULT_FEED_UNAVAILABLE",{symbol,reason:e instanceof Error?e.message:"UNKNOWN"});return new Map<number,Outcome>()})
  ]);
  const overrides=new Map<number,Outcome>(query.rows.map(r=>[new Date(r.expires_at).getTime(),r.outcome as Outcome]));
  const rounds=ends.map(end=>{
   const o=overrides.get(end),value=o||market.get(end)||null;
   const info=getCfdRound(end-1,period);
   return {id:info.roundId,day:info.day,round:info.round,endsAt:end,outcome:value,status:value?"FINAL":"PENDING"};
  });
  return NextResponse.json({symbol,duration:period,rounds},{headers:{"Cache-Control":"no-store"}});
 }catch(e){
  console.error("CFD_ROUND_RESULTS_UNAVAILABLE",e instanceof Error?e.message:"UNKNOWN");
  return NextResponse.json({error:"ROUND_RESULTS_UNAVAILABLE"},{status:503,headers:{"Cache-Control":"no-store"}});
 }
}
