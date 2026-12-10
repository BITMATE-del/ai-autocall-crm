const mapping:Record<string,string>={XAUUSD:"XAU/USD"};
const freshMs=85000;
export const metalSymbol=(symbol:string)=>mapping[symbol]||null;
// Deduplicate quote and settlement calls across users in this server instance.
// No cached value is used once its candle freshness check expires.
const feedCache=new Map<string,{until:number;value:unknown}>();
const pendingFeed=new Map<string,Promise<any>>();
let rateLimitedUntil=0;
// Reserve provider capacity for other operations. At most 30 uncached
// upstream requests/minute per active web instance; one instance is deployed.
let budgetWindow=Math.floor(Date.now()/60000),budgetUsed=0;
const MAX_UPSTREAM_REQUESTS_PER_MINUTE=30;
function claimBudget(){
 const window=Math.floor(Date.now()/60000);
 if(window!==budgetWindow){budgetWindow=window;budgetUsed=0}
 if(budgetUsed>=MAX_UPSTREAM_REQUESTS_PER_MINUTE)throw Error("FEED_BUDGET_EXHAUSTED");
 budgetUsed++;
}
async function data(path:string,params:Record<string,string>){
 const key=process.env.TWELVE_DATA_API_KEY;
 if(!key)throw Error("FEED_NOT_CONFIGURED");
 const cacheKey=path+":"+JSON.stringify(params);
 const now=Date.now(),saved=feedCache.get(cacheKey);
 if(saved&&saved.until>now)return saved.value;
 if(rateLimitedUntil>now)throw Error("FEED_RATE_LIMITED");
 const pending=pendingFeed.get(cacheKey);
 if(pending)return pending;
 const request=(async()=>{
  claimBudget();
  const url=new URL("https://api.twelvedata.com/"+path);
  for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
  const response=await fetch(url,{headers:{"Authorization":"apikey "+key},cache:"no-store",signal:AbortSignal.timeout(7000)});
  const body=await response.json().catch(()=>null);
  const code=Number(body?.code||0);
  if(response.status===429||code===429){
   rateLimitedUntil=Date.now()+65000;
   throw Error("FEED_RATE_LIMITED");
  }
  if(!response.ok)throw Error("FEED_HTTP_"+response.status);
  if(body?.status==="error"||body?.code)throw Error("FEED_RESPONSE_"+(body.code||"ERROR"));
  // A historical range that can still acquire new 1-minute candles is NOT immutable.
  // Cache only truly completed historical windows for an hour; current and
  // recently matured ranges must refresh, otherwise every order sees one close.
  const rangeEnd=params.end_date?Date.parse(params.end_date.endsWith("Z")?params.end_date:params.end_date+"Z"):NaN;
  const immutableHistory=path==="time_series"&&Number.isFinite(rangeEnd)&&rangeEnd<Date.now()-90*60000;
  const expiry=Date.now()+(path==="time_series"?(immutableHistory?60*60000:15000):60000);
  feedCache.set(cacheKey,{until:expiry,value:body});
  if(feedCache.size>300){for(const [k,v] of feedCache){if(v.until<Date.now())feedCache.delete(k)}}
  return body;
 })();
 pendingFeed.set(cacheKey,request);
 try{return await request}finally{pendingFeed.delete(cacheKey)}
}

type MetalCandle={at:number;close:number};
export async function metalCandles(symbol:string,start:number,end:number):Promise<MetalCandle[]>{
 const tv=metalSymbol(symbol);if(!tv)throw Error("UNSUPPORTED_SYMBOL");
 const fmt=(t:number)=>new Date(t).toISOString().slice(0,19);
 // All recent entry quotes and expiries share ONE request key instead of
 // generating a distinct upstream request for every member's expiry timestamp.
 const nearNow=end>=Date.now()-90*60000;
 const groupMs=30*60000;
 const bucket=Math.floor(end/groupMs)*groupMs;
 const params:Record<string,string>=nearNow
  ?{symbol:tv,interval:"1min",timezone:"UTC",outputsize:"120"}
  :{symbol:tv,interval:"1min",timezone:"UTC",start_date:fmt(bucket-15*60000),end_date:fmt(bucket+groupMs)};

 const d=await data("time_series",params);
 if(!Array.isArray(d.values))throw Error("MINUTE_SERIES_UNAVAILABLE");
 return d.values.map((v:{datetime?:string;close?:string})=>({
  at:Date.parse(String(v.datetime||"").replace(" ","T")+"Z"),
  close:Number(v.close)
 })).filter((x:MetalCandle)=>Number.isFinite(x.at)&&Number.isFinite(x.close)&&x.close>0)
  .sort((a:MetalCandle,b:MetalCandle)=>b.at-a.at);
}
/** Market prices for a liquid metal must not be treated as newly varying
 * candles if the upstream provider repeats a stale identical close for
 * several consecutive, timestamped minutes. Halt rather than manufacture
 * DRAW refunds or use a price detached from the visible chart.
 */
function assertGoldFeedProgress(bars:MetalCandle[],cutoff:number){
 const closed=bars.filter(b=>b.at+60000<=cutoff);
 if(closed.length<4)throw Error("INSUFFICIENT_GOLD_PRICE_HISTORY");
 const recent=closed.slice(0,4);
 for(let i=1;i<recent.length;i++)if(recent[i-1].at-recent[i].at!==60000)throw Error("GOLD_FEED_CANDLE_GAP");
 if(recent.every(b=>b.close===recent[0].close))throw Error("GOLD_FEED_FROZEN_REPEATED_PRICE");
}
export async function metalEntryQuote(symbol:string){
 const now=Date.now();
 const bars=await metalCandles(symbol,now-30*60000,now);
 const closed=bars.filter(b=>b.at+60000<=now&&now-(b.at+60000)<12*60000);
 const bar=closed[0];
 if(bar&&now-(bar.at+60000)<=freshMs)assertGoldFeedProgress(bars,now);
 if(!bar||now-(bar.at+60000)>freshMs)throw Error("STALE_GOLD_ENTRY_BAR");
 if(closed.length<3||bar.at-closed[closed.length-1].at<2*60000)throw Error("INSUFFICIENT_GOLD_SETTLEMENT_HISTORY");
 return {price:bar.close,timestamp:bar.at+60000,source:"TWELVE_DATA_1MIN_CLOSED",symbol:metalSymbol(symbol)};
}
export async function metalCurrent(symbol:string){
 const now=Date.now();
 const bars=await metalCandles(symbol,now-12*60000,now);
 // Use only completed 1-minute bars and never treat chart quotes as executable prices.
 const bar=bars.find(x=>x.at+60000<=now);
 if(!bar)throw Error("MINUTE_BAR_UNAVAILABLE");
 if(now-(bar.at+60000)>freshMs)throw Error("STALE_MINUTE_BAR");
 return {price:bar.close,timestamp:bar.at+60000,source:"TWELVE_DATA_1MIN_CLOSED",symbol:metalSymbol(symbol)};
}
export async function metalSettlement(symbol:string,expiry:number,entryAt?:number){
 if(expiry>Date.now()-5000)throw Error("CANDLE_PENDING");
 if(!Number.isFinite(expiry)||expiry<=0)throw Error("INVALID_EXPIRY");
 // Historical bars are retrieved by the actual expiry minute. We must never
 // settle against a candle closed before the order was placed, even if a
 // delayed provider feed still lists it as the last available candle.
 const bars=await metalCandles(symbol,expiry-6*60000,expiry);
 const bar=bars.find(x=>x.at+60000<=expiry);
 const candleCloseAt=bar?bar.at+60000:0;
 if(!bar||expiry-candleCloseAt>=60000)throw Error("SETTLEMENT_CANDLE_PENDING");
 // Evaluate contiguous minutes around actual expiry. Missing updates or four
 // exact repeated closes are a data incident, NOT a legitimate DRAW.
 assertGoldFeedProgress(bars,expiry);
 if(entryAt!==undefined&&(!Number.isFinite(entryAt)||candleCloseAt<=entryAt))throw Error("SETTLEMENT_CANDLE_PRECEDES_ENTRY");
 return bar.close;
}

export async function metalSymbolSearch(term:string){
 const d=await data("symbol_search",{symbol:term,outputsize:"10"});
 const values=Array.isArray(d.data)?d.data:[];
 return values.filter((v:{symbol?:string;instrument_name?:string;type?:string})=>/XAG|SILVER/i.test(String(v.symbol||"")+" "+String(v.instrument_name||""))).slice(0,8).map((v:{symbol?:string;instrument_name?:string;type?:string})=>({symbol:v.symbol,name:v.instrument_name,type:v.type}));
}
