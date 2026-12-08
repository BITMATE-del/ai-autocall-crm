import {NextResponse} from "next/server";
import {currentUser} from "@/lib/auth";
import {actorFor,permitted} from "@/lib/org-access";
import {getMemberLogs} from "@/lib/member-logs-query";
export const dynamic="force-dynamic";
export async function GET(req:Request){
 const u=await currentUser();
 if(!u?.id)return NextResponse.json({error:"LOGIN_REQUIRED"},{status:401});
 const actor=await actorFor(u.id).catch(()=>null);
 if(!actor?.active||!actor.org||actor.role==="ADMIN"||!(await permitted(actor,"MEMBER_ACTIVITY_VIEW")))
   return NextResponse.json({error:"PERMISSION_DENIED"},{status:403});
 // Never accept a role, referral code, organization ID, or target scope from query params.
 return getMemberLogs(req,{id:actor.id,role:actor.role,org:actor.org});
}
