import {NextResponse} from "next/server";
import {activeNasdaqContract,nasdaqLatestTrade} from "@/lib/massive-nasdaq";
export const dynamic="force-dynamic";
export async function GET(){
 if(!process.env.MASSIVE_API_KEY)return NextResponse.json({symbol:"NQ",quoteAvailable:false,tradeEnabled:false},{headers:{"Cache-Control":"no-store"}});
 try{
  const contract=await activeNasdaqContract();
  const q=await nasdaqLatestTrade(contract);
  return NextResponse.json({symbol:"NQ",price:q.price,asOf:q.timestamp,contract,quoteAvailable:true,tradeEnabled:process.env.KM_NASDAQ_CFD_TRADING_ENABLED==="true"&&process.env.MASSIVE_FUTURES_PAID==="true"},{headers:{"Cache-Control":"public, max-age=3"}});
 }catch(e){console.warn("NASDAQ_QUOTE_UNAVAILABLE",{reason:e instanceof Error?e.message:"UNKNOWN"});return NextResponse.json({symbol:"NQ",quoteAvailable:false,tradeEnabled:false},{headers:{"Cache-Control":"no-store"}})}
}