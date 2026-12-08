import {NextResponse} from "next/server";
import {currentUser,database,isAdmin} from "@/lib/auth";
import {getMemberLogs} from "@/lib/member-logs-query";
export const dynamic="force-dynamic";
export async function GET(req:Request){
 const u=await currentUser();
 if(!u?.id||!(await isAdmin(u.id)))return NextResponse.json({error:"HEADQUARTERS_ONLY"},{status:403});
 const r=await database().query("SELECT role FROM km_admin_roles WHERE user_id=$1",[u.id]).catch(()=>({rows:[]}));
 if(r.rows[0]?.role!=="SUPER_ADMIN")return NextResponse.json({error:"HEADQUARTERS_ONLY"},{status:403});
 return getMemberLogs(req,{id:u.id,role:"ADMIN",org:null});
}
