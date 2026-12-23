/**
 * VELTRO-derived Massive Futures NQ feed. Server-only; never expose the API key.
 * Prices must be genuine contract trades; no continuous-futures synthetic fills.
 * Each order stores the exact contract ticker to prevent rollover mixing.
 */
export const isNasdaqProduct=(s:string)=>s==="NQ";
export const isNasdaqContract=(s:string)=>/^NQ[FGHJKMNQUVXZ][0-9]{1,2}$/.test(s);
type FutureRow={ticker?:string;days_to_maturity?:number;price?:number|string;timestamp?:number|string;window_start?:number|string;open?:number;high?:number;low?:number;close?:number;volume?:number};
export type NasdaqCandle={time:number;open:number;high:number;low:number;close:number;volume:number};
const cache=new Map<string,{until:number;results:FutureRow[]}>();
const pending=new Map<string,Promise<FutureRow[]>>();
let nextRequestAt=0;
const cacheTtl=(path:string)=>path.includes("/contracts")?180000:path.includes("/aggs/")?15000:2500;
async function massive(path:string,params:Record<string,string>):Promise<FutureRow[]>{
 const key=process.env.MASSIVE_API_KEY;
 if(!key)throw Error("MASSIVE_NOT_CONFIGURED");
 const cacheId=path+"?"+new URLSearchParams(params).toString();
 const now=Date.now(),hit=cache.get(cacheId);
 if(hit&&hit.until>now)return hit.results;
 const existing=pending.get(cacheId);if(existing)return existing;
 // Use a conservative budget if account tier has not been marked as paid.
 if(process.env.MASSIVE_FUTURES_PAID!=="true"&&now<nextRequestAt)throw Error("MASSIVE_COOLDOWN");
 if(process.env.MASSIVE_FUTURES_PAID!=="true")nextRequestAt=now+16000;
 const work=(async()=>{
  const url=new URL("https://api.massive.com"+path);
  for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
  url.searchParams.set("apiKey",key);
  const resp=await fetch(url,{headers:{"Accept":"application/json"},cache:"no-store",signal:AbortSignal.timeout(7500)});
  if(resp.status===429)throw Error("MASSIVE_RATE_LIMIT");
  if(resp.status===401||resp.status===403)throw Error("MASSIVE_ENTITLEMENT");
  if(!resp.ok)throw Error("MASSIVE_HTTP_"+resp.status);
  const data=await resp.json();
  if(data?.status!=="OK"||!Array.isArray(data.results))throw Error("MASSIVE_BAD_RESPONSE");
  const results=data.results as FutureRow[];
  cache.set(cacheId,{until:Date.now()+cacheTtl(path),results});
  if(cache.size>75)for(const [k,v] of cache)if(v.until<Date.now())cache.delete(k);
  return results;
 })();
 pending.set(cacheId,work);
 try{return await work}finally{pending.delete(cacheId)}
}
export async function activeNasdaqContract(at=Date.now()){
 const date=new Date(at-8*60*60*1000).toISOString().slice(0,10);
 const rows=await massive("/futures/v1/contracts",{product_code:"NQ",date,active:"true",type:"single",limit:"100",sort:"ticker.asc"});
 const sorted=rows.filter((x):x is FutureRow&{ticker:string}=>typeof x.ticker==="string"&&isNasdaqContract(x.ticker)&&Number.isFinite(Number(x.days_to_maturity))&&Number(x.days_to_maturity)>=0)
  .sort((a,b)=>Number(a.days_to_maturity)-Number(b.days_to_maturity));
 if(!sorted[0])throw Error("NASDAQ_CONTRACT_UNAVAILABLE");
 return sorted[0].ticker;
}
function nanosecondsToMs(value:unknown):number{
 try{const v=BigInt(String(value));return Number(v/BigInt(1000000))}catch{return NaN}
}
export async function nasdaqLatestTrade(contract:string,cutoff?:number){
 if(!isNasdaqContract(contract))throw Error("INVALID_NASDAQ_CONTRACT");
 const params:Record<string,string>={sort:"timestamp.desc",limit:"25"};
 // At settlement we must not use any trade occurring after the exact expiry instant.
 if(cutoff!==undefined)params["timestamp.lte"]=(BigInt(Math.floor(cutoff))*BigInt(1000000)).toString();
 const rows=await massive("/futures/v1/trades/"+contract,params);
 const latest=rows.map(row=>({price:Number(row.price),at:nanosecondsToMs(row.timestamp)}))
  .filter(row=>Number.isFinite(row.price)&&row.price>0&&Number.isSafeInteger(row.at)&&(cutoff===undefined||row.at<=cutoff))
  .sort((a,b)=>b.at-a.at)[0];
 if(!latest)throw Error("NASDAQ_TRADE_UNAVAILABLE");
 const moment=cutoff??Date.now();
 // Do not accept delayed or frozen quotes as real-time CFD entry/expiry.
 if(latest.at>moment+1000||moment-latest.at>15000)throw Error("NASDAQ_QUOTE_STALE");
 return {price:latest.price,timestamp:latest.at,contract};
}
/** Percent change against the previous NQ futures daily session close, not a stock-index quote. */
export async function nasdaqDailyChange(contract:string,currentPrice:number):Promise<{change:number;previousClose:number}|null>{
 if(!isNasdaqContract(contract)||!Number.isFinite(currentPrice)||currentPrice<=0)return null;
 const rows=await massive("/futures/v1/aggs/"+contract,{resolution:"1session",sort:"window_start.desc",limit:"5"});
 const valid=rows.map(x=>({at:nanosecondsToMs(x.window_start),close:Number(x.close)}))
  .filter(x=>Number.isFinite(x.at)&&Number.isFinite(x.close)&&x.close>0).sort((a,b)=>b.at-a.at);
 if(valid.length<2||valid[0].at<=valid[1].at)return null;
 const previousClose=valid[1].close;
 const change=(currentPrice-previousClose)/previousClose*100;
 return Number.isFinite(change)&&Math.abs(change)<100?{change,previousClose}:null;
}
export async function nasdaqEntryQuote(){
 if(process.env.KM_NASDAQ_CFD_TRADING_ENABLED!=="true"||process.env.MASSIVE_FUTURES_PAID!=="true")throw Error("NASDAQ_TRADING_DISABLED");
 const contract=await activeNasdaqContract();
 return nasdaqLatestTrade(contract);
}
export async function nasdaqSettlement(symbol:string,expiry:number){
 if(!isNasdaqContract(symbol)||expiry>Date.now()-5000)throw Error("NASDAQ_SETTLEMENT_PENDING");
 const trade=await nasdaqLatestTrade(symbol,expiry);
 return trade.price;
}
const intervals:Record<string,string>={"1m":"1min","3m":"3min","5m":"5min","15m":"15min","1h":"1hour","4h":"4hour","1d":"1session"};
export async function nasdaqCandles(interval:string,latest=false,before?:number,pinnedContract?:string){
 const resolution=intervals[interval];if(!resolution)throw Error("INVALID_NASDAQ_INTERVAL");
 if(pinnedContract&&!isNasdaqContract(pinnedContract))throw Error("INVALID_NASDAQ_CONTRACT");
 if(before!==undefined&&(!Number.isSafeInteger(before)||before<1491177600||before>Math.floor(Date.now()/1000)||!pinnedContract))throw Error("INVALID_NASDAQ_HISTORY_CURSOR");
 const contract=pinnedContract||await activeNasdaqContract();
 const limit=latest?3:2500;
 const params:Record<string,string>={resolution,sort:"window_start.desc",limit:String(limit)};
 if(before!==undefined)params["window_start.lt"]=(BigInt(before)*BigInt(1000000000)).toString();
 const rows=await massive("/futures/v1/aggs/"+contract,params);
 const size=interval==="1m"?60:interval==="3m"?180:interval==="5m"?300:interval==="15m"?900:interval==="1h"?3600:interval==="4h"?14400:86400;
 const source=rows.map(row=>({time:Math.floor(nanosecondsToMs(row.window_start)/1000),open:Number(row.open),high:Number(row.high),low:Number(row.low),close:Number(row.close),volume:Number(row.volume||0)}))
 .filter(c=>Number.isSafeInteger(c.time)&&c.time>1000000000&&[c.open,c.high,c.low,c.close,c.volume].every(Number.isFinite)&&c.open>0&&c.close>0&&c.high>=Math.max(c.open,c.close)&&c.low<=Math.min(c.open,c.close)&&c.volume>=0)
 .sort((a,b)=>a.time-b.time)
 .filter((c,i,arr)=>i===0||c.time!==arr[i-1].time);
 // Massive supports native 3min and 4hour; never approximate these from shorter history.
 const bucketed=new Map<number,NasdaqCandle>();
 for(const bar of source){
  const time=interval==="3m"||interval==="4h"?Math.floor(bar.time/size)*size:bar.time;
  const prior=bucketed.get(time);
  if(prior){prior.high=Math.max(prior.high,bar.high);prior.low=Math.min(prior.low,bar.low);prior.close=bar.close;prior.volume+=bar.volume}
  else bucketed.set(time,{...bar,time});
 }
 const candles=[...bucketed.values()];
 if(!candles.length)throw Error("NASDAQ_NO_CANDLES");
 return {contract,candles,interval,size,hasMore:!latest&&rows.length===limit,oldestTime:candles[0].time};
}
