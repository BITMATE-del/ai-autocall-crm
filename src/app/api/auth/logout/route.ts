import {NextRequest,NextResponse} from "next/server";
import {logout} from "@/lib/auth";
export async function POST(req:NextRequest){
 const origin=req.headers.get("origin");
 const host=(req.headers.get("x-forwarded-host")||req.headers.get("host")||req.nextUrl.host).split(",")[0].trim().toLowerCase();
 try{
  if(origin&&new URL(origin).host.toLowerCase()!==host)return NextResponse.json({error:"INVALID_ORIGIN"},{status:403,headers:{"Cache-Control":"no-store"}});
 }catch{return NextResponse.json({error:"INVALID_ORIGIN"},{status:403,headers:{"Cache-Control":"no-store"}})}
 await logout();
 const response=NextResponse.json({ok:true},{headers:{"Cache-Control":"no-store"}});
 // Expire the same host-only session cookie used by login, including on custom Railway domains.
 response.cookies.set("km_session","",{path:"/",httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",maxAge:0,expires:new Date(0)});
 return response;
}