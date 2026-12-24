import {NextResponse} from "next/server";
import {database,currentUser,isAdmin} from "@/lib/auth";
import {normalizedIp,requestClientIp} from "@/lib/request-ip";
export const dynamic="force-dynamic";
const forbidden=()=>NextResponse.json({error:"FORBIDDEN"},{status:403});
async function operator(){
 const user=await currentUser();
 if(!user?.id||!await isAdmin(user.id))return null;
 const check=await database().query("SELECT 1 FROM km_admin_roles WHERE user_id=$1 AND role='SUPER_ADMIN'",[user.id]);
 return check.rowCount?user:null;
}
async function schema(){
 await database().query(`CREATE TABLE IF NOT EXISTS km_ip_blocks(
  ip TEXT PRIMARY KEY,active BOOLEAN NOT NULL DEFAULT TRUE,
  reason TEXT NOT NULL,created_by UUID NOT NULL REFERENCES km_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_by UUID REFERENCES km_users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
 await database().query(`CREATE TABLE IF NOT EXISTS km_ip_block_audit(
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),ip TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('BLOCK','UNBLOCK')),
  reason TEXT NOT NULL,actor_id UUID NOT NULL REFERENCES km_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
}
function sameOrigin(req:Request){
 const origin=req.headers.get("origin");
 if(!origin)return false;
 try{return new URL(origin).host===(req.headers.get("x-forwarded-host")||req.headers.get("host")||new URL(req.url).host).split(",")[0].trim()}catch{return false}
}
export async function GET(){
 const admin=await operator().catch(()=>null);if(!admin)return forbidden();
 try{
  await schema();
  const [list,audit]=await Promise.all([
   database().query("SELECT ip,active,reason,created_at,updated_at FROM km_ip_blocks ORDER BY active DESC,updated_at DESC LIMIT 300"),
   database().query("SELECT ip,action,reason,created_at FROM km_ip_block_audit ORDER BY created_at DESC LIMIT 80")
  ]);
  return NextResponse.json({blocks:list.rows,history:audit.rows},{headers:{"Cache-Control":"no-store,private"}});
 }catch(e){console.error("IP_BLOCK_LIST_FAILED",e instanceof Error?e.message:"UNKNOWN");return NextResponse.json({error:"IP_BLOCK_LIST_UNAVAILABLE"},{status:503})}
}
export async function POST(req:Request){
 const admin=await operator().catch(()=>null);if(!admin)return forbidden();
 if(!sameOrigin(req))return NextResponse.json({error:"INVALID_ORIGIN"},{status:403});
 const body=await req.json().catch(()=>null);
 const ip=normalizedIp(String(body?.ip||"")),reason=String(body?.reason||"").trim();
 if(!ip||reason.length<5||reason.length>300)return NextResponse.json({error:"INVALID_INPUT"},{status:400});
 // Directly banning the administrator's current address may lock out legitimate
 // people sharing that public IP. Make the operator confirm explicitly.
 const adminIp=requestClientIp(req);
 if(adminIp===ip&&body?.confirmOwnIp!==true)return NextResponse.json({error:"OWN_IP_CONFIRMATION_REQUIRED"},{status:409});
 try{
  await schema();const c=await database().connect();
  try{
   await c.query("BEGIN");
   await c.query(`INSERT INTO km_ip_blocks(ip,active,reason,created_by,updated_by)
    VALUES($1,TRUE,$2,$3,$3)
    ON CONFLICT(ip) DO UPDATE SET active=TRUE,reason=$2,updated_by=$3,updated_at=NOW()`,[ip,reason,admin.id]);
   await c.query("INSERT INTO km_ip_block_audit(ip,action,reason,actor_id) VALUES($1,'BLOCK',$2,$3)",[ip,reason,admin.id]);
   await c.query("COMMIT");return NextResponse.json({ok:true,ip});
  }catch(e){await c.query("ROLLBACK").catch(()=>{});throw e}finally{c.release()}
 }catch(e){console.error("IP_BLOCK_WRITE_FAILED",e instanceof Error?e.message:"UNKNOWN");return NextResponse.json({error:"IP_BLOCK_FAILED"},{status:503})}
}
export async function DELETE(req:Request){
 const admin=await operator().catch(()=>null);if(!admin)return forbidden();
 if(!sameOrigin(req))return NextResponse.json({error:"INVALID_ORIGIN"},{status:403});
 const body=await req.json().catch(()=>null);
 const ip=normalizedIp(String(body?.ip||"")),reason=String(body?.reason||"차단 해제").trim();
 if(!ip||reason.length<2||reason.length>300)return NextResponse.json({error:"INVALID_INPUT"},{status:400});
 try{
  await schema();const c=await database().connect();
  try{
   await c.query("BEGIN");
   const result=await c.query("UPDATE km_ip_blocks SET active=FALSE,updated_by=$2,updated_at=NOW() WHERE ip=$1 AND active=TRUE",[ip,admin.id]);
   if(!result.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"BLOCK_NOT_FOUND"},{status:404})}
   await c.query("INSERT INTO km_ip_block_audit(ip,action,reason,actor_id) VALUES($1,'UNBLOCK',$2,$3)",[ip,reason,admin.id]);
   await c.query("COMMIT");return NextResponse.json({ok:true});
  }catch(e){await c.query("ROLLBACK").catch(()=>{});throw e}finally{c.release()}
 }catch(e){console.error("IP_UNBLOCK_FAILED",e instanceof Error?e.message:"UNKNOWN");return NextResponse.json({error:"IP_UNBLOCK_FAILED"},{status:503})}
}
