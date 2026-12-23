import {NextResponse} from "next/server";
import {activeNasdaqContract,nasdaqLatestTrade,nasdaqCandles,nasdaqDailyChange} from "@/lib/massive-nasdaq";
export const dynamic="force-dynamic";
export async function GET(){
 if(!process.env.MASSIVE_API_KEY)return NextResponse.json({symbol:"NQ",quoteAvailable:false,tradeEnabled:false},{headers:{"Cache-Control":"no-store"}});
 try{
  const contract=await activeNasdaqContract();
  const q=await nasdaqLatestTrade(contract);
  const daily=await nasdaqDailyChange(contract,q.price).catch(()=>null);
  return NextResponse.json({symbol:"NQ",price:q.price,asOf:q.timestamp,contract,change:daily?.change??null,previousClose:daily?.previousClose??null,quoteAvailable:true,tradeEnabled:process.env.KM_NASDAQ_CFD_TRADING_ENABLED==="true"&&process.env.MASSIVE_FUTURES_PAID==="true"},{headers:{"Cache-Control":"public, max-age=3"}});
 }catch(e){
  // During a closed futures session, display the latest genuine historical close,
  // but NEVER mark stale historical data as executable.
  try{const result=await nasdaqCandles("1m",true);const bar=result.candles.at(-1);if(bar?.close){const daily=await nasdaqDailyChange(result.contract,bar.close).catch(()=>null);return NextResponse.json({symbol:"NQ",price:bar.close,asOf:bar.time*1000,contract:result.contract,change:daily?.change??null,previousClose:daily?.previousClose??null,quoteAvailable:true,tradeEnabled:false},{headers:{"Cache-Control":"public, max-age=10"}})}}catch{}
  console.warn("NASDAQ_QUOTE_UNAVAILABLE",{reason:e instanceof Error?e.message:"UNKNOWN"});return NextResponse.json({symbol:"NQ",quoteAvailable:false,tradeEnabled:false},{headers:{"Cache-Control":"no-store"}})
 }
}