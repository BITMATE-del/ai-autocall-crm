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
  const expiry=Date.now()+(path==="quote"?3000:path==="time_series"?(immutableHistory?60*60000:12000):60000);
  feedCache.set(cacheKey,{until:expiry,value:body});
  if(feedCache.size>300){for(const [k,v] of feedCache){if(v.until<Date.now())feedCache.delete(k)}}
  return body;
 })();
 pendingFeed.set(cacheKey,request);
 try{return await request}finally{pendingFeed.delete(cacheKey)}
}

type MetalCandle={at:number;close:number};
export async function metalCandles(symbol:string,start:number,end:number,anchored=false):Promise<MetalCandle[]>{
 const tv=metalSymbol(symbol);if(!tv)throw Error("UNSUPPORTED_SYMBOL");
 const fmt=(t:number)=>new Date(t).toISOString().slice(0,19);
 // All recent entry quotes and expiries share ONE request key instead of
 // generating a distinct upstream request for every member's expiry timestamp.
 const nearNow=!anchored&&end>=Date.now()-90*60000;
 const groupMs=30*60000;
 const bucket=Math.floor(end/groupMs)*groupMs;
 const params:Record<string,string>=nearNow
  ?{symbol:tv,interval:"1min",timezone:"UTC",outputsize:"120"}
  :anchored
   ?{symbol:tv,interval:"1min",timezone:"UTC",start_date:fmt(start),end_date:fmt(end),outputsize:"30"}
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
/** Live GOLD entry quote from the provider quote endpoint (not a completed candle).
 * The upstream timestamp is mandatory, so a stale cached price cannot be
 * relabeled as a fresh server-side price.
 */
function asQuoteTime(v:unknown):number {
 if(typeof v==="number"&&Number.isFinite(v))return v>=1e12?v*1:v>=1e9?v*1000:NaN;
 if(typeof v==="string"){
  const s=v.trim();if(!s)return NaN;
  if(/^\\d{10,13}$/.test(s)){const n=Number(s);return n>=1e12?n:n*1000}
  const utc=/[zZ]$|[+-]\\d\\d:?\\d\\d$/.test(s)?s:s.replace(" ","T")+"Z";
  return Date.parse(utc);
 }
 return NaN;
}
export async function metalEntryQuote(symbol:string){
 const tv=metalSymbol(symbol);if(!tv)throw Error("UNSUPPORTED_SYMBOL");
 const d=await data("quote",{symbol:tv,timezone:"UTC"});
 const price=Number(d?.close);
 if(!Number.isFinite(price)||price<=0)throw Error("INVALID_GOLD_LIVE_QUOTE");
 // Quote.timestamp refers to the OPENING of the quote's candle; it is NOT
 // guaranteed to represent when the latest price was received.
 // last_update_at is the upstream feed-update time (introduced Apr 2025).
 const lastUpdateAt=asQuoteTime(d?.last_update_at);
 let timestamp=lastUpdateAt;
 let source="TWELVE_DATA_LIVE_QUOTE";
 if(!Number.isFinite(timestamp)||Date.now()-timestamp>110000){
  // Older quote responses may omit last_update_at or return a stale update time. Cross-check against
  // an actual recently completed minute candle instead of trusting
  // the quote's day/candle-opening timestamp.
  const now=Date.now();
  const bars=await metalCandles(symbol,now-12*60000,now);
  const recent=bars.find(x=>x.at+60000<=now);
  if(!recent||now-(recent.at+60000)>110000)throw Error("STALE_GOLD_MINUTE_FEED");
  if(Math.abs(price-recent.close)/recent.close>0.015)throw Error("GOLD_QUOTE_CANDLE_MISMATCH");
  timestamp=recent.at+60000;
  source="TWELVE_DATA_LIVE_QUOTE_CANDLE_VERIFIED";
 }
 const age=Date.now()-timestamp;
 if(age< -15000||age>110000)throw Error("STALE_GOLD_LIVE_QUOTE");
 return {price,timestamp,source,symbol:tv};
}
export async function metalCurrent(symbol:string){return metalEntryQuote(symbol)}
/** For 1-minute OHLC data, the close for the minute CONTAINING the expiry
 * is the first candle-close after the actual expiry. The provider must have
 * published that completed candle before the settlement becomes final.
 * This can delay settlement by up to ~1 minute, but never uses a candle that
 * closed before the trade's expiry as if it were a live expiry tick.
 */
export async function metalSettlement(symbol:string,expiry:number,entryAt?:number){
 if(!Number.isFinite(expiry)||expiry<=0)throw Error("INVALID_EXPIRY");
 if(expiry>Date.now()-5000)throw Error("CANDLE_PENDING");
 const targetOpen=Math.floor((expiry-1)/60000)*60000;
 const targetClose=targetOpen+60000;
 if(Date.now()<targetClose+5000)throw Error("SETTLEMENT_CANDLE_PENDING");
 // First query the exact historical range; some providers omit a candle
 // on a narrowly bounded window while including it in a larger recent series.
 let bars=await metalCandles(symbol,targetOpen-5*60000,targetClose,true);
 let bar=bars.find(x=>x.at===targetOpen);
 if(!bar){
  const recent=await metalCandles(symbol,targetOpen-60*60000,Date.now());
  bar=recent.find(x=>x.at===targetOpen);
  if(!bar){
   console.error("GOLD_EXPIRY_CANDLE_NOT_FOUND",{targetOpen:new Date(targetOpen).toISOString(),anchoredLatest:bars[0]?.at?new Date(bars[0].at).toISOString():null,recentLatest:recent[0]?.at?new Date(recent[0].at).toISOString():null});
   throw Error("SETTLEMENT_CANDLE_NOT_PUBLISHED");
  }
 }
 if(entryAt!==undefined&&(!Number.isFinite(entryAt)||targetClose<=entryAt))throw Error("SETTLEMENT_CANDLE_PRECEDES_ENTRY");
 if(!Number.isFinite(bar.close)||bar.close<=0)throw Error("INVALID_GOLD_SETTLEMENT_PRICE");
 return bar.close;
}

export async function metalSymbolSearch(term:string){
 const d=await data("symbol_search",{symbol:term,outputsize:"10"});
 const values=Array.isArray(d.data)?d.data:[];
 return values.filter((v:{symbol?:string;instrument_name?:string;type?:string})=>/XAG|SILVER/i.test(String(v.symbol||"")+" "+String(v.instrument_name||""))).slice(0,8).map((v:{symbol?:string;instrument_name?:string;type?:string})=>({symbol:v.symbol,name:v.instrument_name,type:v.type}));
}
