import {NextResponse} from "next/server";
import {getKrStockQuote} from "@/lib/kr-stock-quote";
export const dynamic="force-dynamic";

/** Valuation prices must use the same verified domestic quote provider as orders.
 * Name lookup is informational and must not affect pricing if it fails.
 */
export async function GET(req:Request){
 const symbol=new URL(req.url).searchParams.get("symbol")||"";
 const feedSymbol=symbol==="0035SO"?"0035S0":symbol;
 if(!/^[A-Z0-9]{6}$/.test(symbol))return NextResponse.json({error:"INVALID_SYMBOL"},{status:400});
 try{
  const quote=await getKrStockQuote(symbol,false);
  let name=symbol;
  try{
   const r=await fetch("https://m.stock.naver.com/api/stock/"+symbol+"/basic",{cache:"no-store",signal:AbortSignal.timeout(4500)});
   if(r.ok){const d=await r.json();if(typeof d.stockName==="string"&&d.stockName.trim())name=d.stockName.trim()}
  }catch{/* A name-provider failure must never substitute an unverified price. */}
  return NextResponse.json({symbol,name,price:quote.price,asOf:quote.asOf,marketStatus:quote.marketStatus,source:quote.provider,tradeable:false},{headers:{"Cache-Control":"private, no-store"}});
 }catch(e){
  console.error("STOCK_VALUATION_REFERENCE_UNAVAILABLE",{symbol,error:e instanceof Error?e.message:"UNKNOWN"});
  return NextResponse.json({error:"REFERENCE_QUOTE_UNAVAILABLE"},{status:503,headers:{"Cache-Control":"no-store"}});
 }
}
