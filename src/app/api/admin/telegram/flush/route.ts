import {NextRequest,NextResponse} from "next/server";
import {currentUser,isAdmin} from "@/lib/auth";
import {deliverAlerts} from "@/lib/telegram-alerts";
export const dynamic="force-dynamic";
export async function POST(req:NextRequest){
 const user=await currentUser();
 if(!user?.id||!(await isAdmin(user.id)))return NextResponse.json({error:"FORBIDDEN"},{status:403});
 const origin=req.headers.get("origin");
 const host=(req.headers.get("x-forwarded-host")||req.headers.get("host")||req.nextUrl.host).split(",")[0].trim();
 if(!origin||new URL(origin).host!==host)return NextResponse.json({error:"INVALID_ORIGIN"},{status:403});
 if(process.env.KM_SERVICE_MODE!=="admin")return NextResponse.json({error:"ADMIN_ONLY"},{status:403});
 try{return NextResponse.json({ok:true,...await deliverAlerts()},{headers:{"Cache-Control":"no-store"}})}
 catch(e){console.error("HFM_TG_ADMIN_FLUSH_FAILED",e instanceof Error?e.message:String(e));return NextResponse.json({error:"DELIVERY_CHECK_FAILED",message:"대기 알림 전송 상태 확인 중 오류가 발생했습니다."},{status:503})}
}
