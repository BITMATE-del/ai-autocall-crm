import {NextResponse} from "next/server";
export const dynamic="force-dynamic";
const allowed=new Set(["BTCUSDT","ETHUSDT","SOLUSDT","XRPUSDT","BNBUSDT","DOGEUSDT"]);
const intervals=new Set(["1m","3m","5m","15m","1h","4h","1d"]);
type Candle={time:number;open:number;high:number;low:number;close:number;volume:number};
const cache=new Map<string,{expires:number;data:Candle[]}>();
export async function GET(req:Request){
 const u=new URL(req.url),symbol=(u.searchParams.get("symbol")||"").toUpperCase(),interval=u.searchParams.get("interval")||"1m";
 if(!allowed.has(symbol)||!intervals.has(interval))return NextResponse.json({error:"INVALID_SYMBOL_OR_INTERVAL"},{status:400});
 const latest=u.searchParams.get("latest")==="1";
 const key=symbol+":"+interval+(latest?":latest":":history"),saved=cache.get(key);
 if(saved&&saved.expires>Date.now())return NextResponse.json({symbol,interval,source:"BINANCE_SPOT_KLINES",candles:saved.data},{headers:{"Cache-Control":"no-store"}});
 try{
  const bars:Candle[]=[];let endTime:number|undefined=undefined;
  // Binance spot archive; three sequential windows supply up to 3000 real historical bars.
  for(let page=0;page<(latest?1:3);page++){
   const url=new URL("https://data-api.binance.vision/api/v3/klines");
   url.searchParams.set("symbol",symbol);url.searchParams.set("interval",interval);url.searchParams.set("limit",latest?"3":"1000");
   if(endTime!==undefined)url.searchParams.set("endTime",String(endTime));
   const response=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(8500)});
   if(!response.ok)throw Error("BINANCE_HTTP_"+response.status);
   const payload=await response.json();
   if(!Array.isArray(payload)||!payload.length)break;
   const pageBars:Candle[]=payload.map((r:unknown[])=>({time:Math.floor(Number(r[0])/1000),open:Number(r[1]),high:Number(r[2]),low:Number(r[3]),close:Number(r[4]),volume:Number(r[5])})).filter((r:Candle)=>Number.isFinite(r.time)&&r.open>0&&r.high>=Math.max(r.open,r.close)&&r.low<=Math.min(r.open,r.close)&&Number.isFinite(r.volume));
   if(!pageBars.length)break;
   bars.unshift(...pageBars);
   endTime=Number(payload[0][0])-1;
   if(payload.length<1000)break;
  }
  const sorted=[...new Map(bars.map(b=>[b.time,b])).values()].sort((a,b)=>a.time-b.time);
  if(!sorted.length)throw Error("EMPTY_CANDLES");
  cache.set(key,{data:sorted,expires:Date.now()+(latest?7500:60000)});
  if(cache.size>30){for(const [k,v] of cache)if(v.expires<Date.now())cache.delete(k)}
  return NextResponse.json({symbol,interval,source:"BINANCE_SPOT_KLINES",candles:sorted},{headers:{"Cache-Control":"no-store"}});
 }catch(e){
  if(saved?.data?.length)return NextResponse.json({symbol,interval,source:"BINANCE_SPOT_KLINES_CACHED",stale:true,candles:saved.data},{headers:{"Cache-Control":"no-store"}});
  return NextResponse.json({error:"CANDLE_FEED_UNAVAILABLE"},{status:503});
 }
}
