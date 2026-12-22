import {getKisDailyCandles} from "@/lib/kis-stock-chart";
import {getKisStockQuote} from "@/lib/kis-stock-quote";
import {NextResponse} from "next/server";
export const dynamic="force-dynamic";
const number=(v:unknown)=>Number(String(v??"").replace(/,/g,""));
export async function GET(req:Request){
 const url=new URL(req.url),symbol=String(url.searchParams.get("symbol")||"");
 if(!/^[A-Z0-9]{6}$/.test(symbol))return NextResponse.json({error:"INVALID_SYMBOL"},{status:400});
 const feedSymbol=symbol==="0035SO"?"0035S0":symbol;
 const period=String(url.searchParams.get("period")||"day");
 if(process.env.KM_STOCK_QUOTE_PROVIDER==="KIS"){
  try{
   const [candles,quote]=await Promise.all([getKisDailyCandles(feedSymbol,period),getKisStockQuote(feedSymbol)]);
   return NextResponse.json({source:"KIS_OFFICIAL_DAILY",tradeable:false,symbol,name:symbol,price:quote.price,change:quote.price-quote.previousClose,rate:(quote.price-quote.previousClose)/quote.previousClose*100,marketStatus:quote.marketStatus,asOf:quote.asOf,candles},{headers:{"Cache-Control":"no-store"}});
  }catch(e){console.warn("KIS_DAILY_FALLBACK",e instanceof Error?e.message:"UNAVAILABLE")}
 }

 
 try{
 const [quoteRes,historyRes]=await Promise.all([
 fetch("https://polling.finance.naver.com/api/realtime/domestic/stock/"+symbol,{cache:"no-store",signal:AbortSignal.timeout(6500),headers:{Accept:"application/json"}}).catch(()=>null),
 fetch("https://fchart.stock.naver.com/sise.nhn?symbol="+symbol+"&timeframe="+(period==="week"?"week":period==="month"?"month":"day")+"&count=1200&requestType=0",{cache:"no-store",signal:AbortSignal.timeout(8500),headers:{Accept:"application/xml"}})
 ]);
 if(!historyRes.ok)throw Error("NAVER_HISTORY_UNAVAILABLE");
 const q=quoteRes?.ok?await quoteRes.json().catch(()=>null):null,xml=await historyRes.text();
 const item=q?.datas?.find((d:{itemCode?:string})=>d.itemCode===feedSymbol);
 const matches=Array.from(xml.matchAll(/<item\s+data="(\d{8}\|[0-9|]+)"\s*\/>/g));
 const candles=matches.map(m=>{const [date,o,h,l,c,v]=m[1].split("|");return {time:date.slice(0,4)+"-"+date.slice(4,6)+"-"+date.slice(6,8),open:Number(o),high:Number(h),low:Number(l),close:Number(c),volume:Number(v)}})
 .filter(d=>Number.isSafeInteger(d.close)&&d.close>0&&d.open>0&&d.high>=Math.max(d.open,d.close)&&d.low<=Math.min(d.open,d.close)&&Number.isFinite(d.volume))
 .sort((a,b)=>a.time.localeCompare(b.time))
 .filter((d,i,a)=>i===0||d.time!==a[i-1].time);
 if(candles.length===0)throw Error("NAVER_DATA_UNAVAILABLE");
 const latest=candles[candles.length-1],previous=candles.length>1?candles[candles.length-2]:null;
 const price=item&&number(item.closePrice)>0?number(item.closePrice):latest.close;
 const change=item?number(item.compareToPreviousClosePrice):previous?latest.close-previous.close:0;
 return NextResponse.json({source:"NAVER_UNOFFICIAL_PREVIEW",tradeable:false,symbol,name:item?.stockName||symbol,price,change,rate:item?Number(item.fluctuationsRatio):null,marketStatus:item?.marketStatus||"UNKNOWN",asOf:item?.localTradedAt||latest.time,quoteAvailable:Boolean(item),candles},{headers:{"Cache-Control":"no-store"}});
 }catch{return NextResponse.json({error:"NAVER_PREVIEW_UNAVAILABLE",tradeable:false},{status:503})}
}
