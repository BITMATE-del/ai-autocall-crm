import {requestClientIp} from "@/lib/request-ip";
import {NextResponse} from "next/server";
import {currentUser,database,isAdmin} from "@/lib/auth";
import {recordMemberActivity} from "@/lib/member-activity";
export const dynamic="force-dynamic";
export async function POST(req:Request){
 const origin=req.headers.get("origin"),host=(req.headers.get("x-forwarded-host")||req.headers.get("host")||new URL(req.url).host).split(",")[0].trim();
 try{if(!origin||new URL(origin).host!==host)return NextResponse.json({error:"INVALID_ORIGIN"},{status:403})}catch{return NextResponse.json({error:"INVALID_ORIGIN"},{status:403})}
 const u=await currentUser();if(!u?.id)return NextResponse.json({ok:false},{status:401});
 if(await isAdmin(u.id))return NextResponse.json({ok:true});
 const body=await req.json().catch(()=>null);
 const path=String(body?.page||"");
 const allowed=new Set(["/","/cfd","/assets","/support","/auth"]);
 if(!allowed.has(path))return NextResponse.json({error:"INVALID_PAGE"},{status:400});
 try{await recordMemberActivity(u.id,path,requestClientIp(req));return NextResponse.json({ok:true},{headers:{"Cache-Control":"no-store"}})}
 catch(e){console.error("MEMBER_ACTIVITY_WRITE_FAILED",e instanceof Error?e.message:"ERROR");return NextResponse.json({error:"UNAVAILABLE"},{status:503})}
}
