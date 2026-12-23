import {NextRequest,NextResponse} from "next/server";
import {logout} from "@/lib/auth";
export async function POST(req:NextRequest){
 const origin=req.headers.get("origin");
 // Railway can expose an internal host in NextRequest while the browser uses the custom domain.
 const trustedHosts=new Set(["hfm-cfd.co.kr","jay-sol-web-production.up.railway.app"]);
 for(const header of ["host","x-forwarded-host"]){
  const value=req.headers.get(header)?.split(",")[0].trim().toLowerCase();
  if(value)trustedHosts.add(value);
 }
 trustedHosts.add(req.nextUrl.host.toLowerCase());
 try{
  if(origin){
   const parsed=new URL(origin);
   if(parsed.protocol!=="https:"&&!["localhost","127.0.0.1"].includes(parsed.hostname))throw Error("INVALID_ORIGIN");
   if(!trustedHosts.has(parsed.host.toLowerCase()))throw Error("INVALID_ORIGIN");
  }
 }catch{return NextResponse.json({error:"INVALID_ORIGIN"},{status:403,headers:{"Cache-Control":"no-store"}})}
 await logout();
 const response=NextResponse.json({ok:true},{headers:{"Cache-Control":"no-store"}});
 // Expire the same host-only session cookie used by login, including on custom Railway domains.
 response.cookies.set("km_session","",{path:"/",httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",maxAge:0,expires:new Date(0)});
 return response;
}