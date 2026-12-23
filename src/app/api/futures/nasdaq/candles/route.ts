import {NextResponse} from "next/server";
import {currentUser} from "@/lib/auth";
import {nasdaqCandles} from "@/lib/massive-nasdaq";
export const dynamic="force-dynamic";
export async function GET(req:Request){
 const user=await currentUser();if(!user?.id)return NextResponse.json({error:"LOGIN_REQUIRED"},{status:401});
 const u=new URL(req.url),interval=u.searchParams.get("interval")||"1m",latest=u.searchParams.get("latest")==="1";
 if(!["1m","3m","5m","15m","1h","4h","1d"].includes(interval))return NextResponse.json({error:"INVALID_INTERVAL"},{status:400});
 try{const data=await nasdaqCandles(interval,latest);return NextResponse.json(data,{headers:{"Cache-Control":"private, no-store"}})}
 catch(e){console.warn("NASDAQ_CHART_UNAVAILABLE",{reason:e instanceof Error?e.message:"UNKNOWN"});return NextResponse.json({error:"CHART_UNAVAILABLE"},{status:503,headers:{"Cache-Control":"no-store"}})}
}