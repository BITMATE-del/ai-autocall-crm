import {NextResponse} from "next/server";
import {nasdaqCandles} from "@/lib/massive-nasdaq";
export const dynamic="force-dynamic";
export async function GET(req:Request){
 const u=new URL(req.url),interval=u.searchParams.get("interval")||"1m",latest=u.searchParams.get("latest")==="1";
 const beforeRaw=u.searchParams.get("before"),contract=u.searchParams.get("contract")||undefined;
 const before=beforeRaw===null?undefined:Number(beforeRaw);
 if(beforeRaw!==null&&(!Number.isSafeInteger(before)||!contract||latest))return NextResponse.json({error:"INVALID_HISTORY_CURSOR"},{status:400});
 if(!["1m","3m","5m","15m","1h","4h","1d"].includes(interval))return NextResponse.json({error:"INVALID_INTERVAL"},{status:400});
 try{const data=await nasdaqCandles(interval,latest,before,contract);return NextResponse.json(data,{headers:{"Cache-Control":"public, max-age=5, stale-while-revalidate=10"}})}
 catch(e){console.warn("NASDAQ_CHART_UNAVAILABLE",{reason:e instanceof Error?e.message:"UNKNOWN"});return NextResponse.json({error:"CHART_UNAVAILABLE"},{status:503,headers:{"Cache-Control":"no-store"}})}
}