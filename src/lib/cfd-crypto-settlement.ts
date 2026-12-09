/** Verified Binance public historical aggregate trade at or before CFD expiry.
 * Binance's historical aggTrades endTime-only query returns the newest trades
 * up to that timestamp. No ticker or post-expiry quote can determine a result.
 */
const symbols=new Set(["BTCUSDT","ETHUSDT","SOLUSDT","XRPUSDT","BNBUSDT","DOGEUSDT"]);
const cached=new Map<string,{until:number;value:number}>();
const pending=new Map<string,Promise<number>>();
export async function cryptoSettlement(symbol:string,expiry:number,_duration:number){
 if(!symbols.has(symbol))throw Error("UNSUPPORTED_SYMBOL");
 if(!Number.isFinite(expiry)||expiry>Date.now()-5000)throw Error("CANDLE_PENDING");
 const cacheKey=symbol+":"+expiry;
 const hit=cached.get(cacheKey);
 if(hit&&hit.until>Date.now())return {exit:hit.value,source:"BINANCE_AGGTRADE_EXPIRY"};
 const existing=pending.get(cacheKey);
 if(existing)return {exit:await existing,source:"BINANCE_AGGTRADE_EXPIRY"};
 const operation=(async()=>{
  const url=new URL("https://data-api.binance.vision/api/v3/aggTrades");
  url.searchParams.set("symbol",symbol);
  // endTime without startTime returns the most recent rows UP TO expiry.
  // startTime+limit returns the earliest rows in the interval and can miss
  // the expiry price when the instrument is highly traded.
  url.searchParams.set("endTime",String(Math.floor(expiry)));
  url.searchParams.set("limit","1000");
  const res=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(6500)});
  if(!res.ok)throw Error("HISTORICAL_TRADE_HTTP_"+res.status);
  const json:unknown=await res.json().catch(()=>null);
  if(!Array.isArray(json))throw Error("HISTORICAL_TRADE_INVALID");
  const valid=json.filter((v):v is {T:number;p:string}=>typeof v==="object"&&v!==null&&
    Number.isFinite(Number((v as {T?:unknown}).T))&&Number((v as {T:number}).T)<=expiry&&
    Number((v as {T:number}).T)>=expiry-10000&&
    Number.isFinite(Number((v as {p?:unknown}).p))&&Number((v as {p:string}).p)>0)
    .sort((a,b)=>b.T-a.T);
  if(!valid[0])throw Error("SETTLEMENT_TRADE_PENDING");
  const exit=Number(valid[0].p);
  cached.set(cacheKey,{until:Date.now()+60*60000,value:exit});
  if(cached.size>1000)for(const [key,value] of cached){if(value.until<Date.now())cached.delete(key)}
  return exit;
 })();
 pending.set(cacheKey,operation);
 try{return {exit:await operation,source:"BINANCE_AGGTRADE_EXPIRY"}}
 finally{pending.delete(cacheKey)}
}
