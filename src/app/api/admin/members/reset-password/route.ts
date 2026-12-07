import {NextRequest,NextResponse} from "next/server";
import {randomBytes,randomUUID} from "node:crypto";
import bcrypt from "bcryptjs";
import {currentUser,database,isAdmin,clearThrottle} from "@/lib/auth";
export const dynamic="force-dynamic";
export async function POST(req:NextRequest){
 const admin=await currentUser();
 if(!admin?.id||!(await isAdmin(admin.id)))return NextResponse.json({error:"FORBIDDEN"},{status:403});
 const origin=req.headers.get("origin"),host=(req.headers.get("x-forwarded-host")||req.headers.get("host")||req.nextUrl.host).split(",")[0].trim();
 if(!origin||new URL(origin).host!==host)return NextResponse.json({error:"INVALID_ORIGIN"},{status:403});
 const role=await database().query("SELECT role FROM km_admin_roles WHERE user_id=$1",[admin.id]);
 if(role.rows[0]?.role!=="SUPER_ADMIN")return NextResponse.json({error:"HEADQUARTERS_ONLY"},{status:403});
 const b=await req.json().catch(()=>null),id=String(b?.id||""),chosenPassword=b?.newPassword;
 if(!/^[0-9a-f-]{36}$/i.test(id)||id===admin.id)return NextResponse.json({error:"INVALID_MEMBER"},{status:400});
 // Allow HQ to choose a new password and view it before saving. Existing passwords are one-way hashes and cannot be displayed.
 if(chosenPassword!==undefined&&(typeof chosenPassword!=="string"||chosenPassword.length<10||chosenPassword.length>128||!/[A-Za-z]/.test(chosenPassword)||!/[0-9]/.test(chosenPassword)))return NextResponse.json({error:"PASSWORD_POLICY",message:"새 비밀번호는 영문과 숫자를 포함해 10~128자로 입력해 주세요."},{status:400});
 const password=typeof chosenPassword==="string"?chosenPassword:"Hm!"+randomBytes(15).toString("base64url");
 const hash=await bcrypt.hash(password,12);
 const c=await database().connect();
 try{
  await c.query("BEGIN");
  const target=await c.query("SELECT id,username FROM km_users WHERE id=$1 FOR UPDATE",[id]);
  if(!target.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"MEMBER_NOT_FOUND"},{status:404})}
  const privileged=await c.query("SELECT 1 FROM km_admin_roles WHERE user_id=$1",[id]);
  if(privileged.rowCount){await c.query("ROLLBACK");return NextResponse.json({error:"ADMIN_TARGET_DENIED"},{status:403})}
  await c.query("UPDATE km_users SET password_hash=$2 WHERE id=$1",[id,hash]);
  const persisted=(await c.query("SELECT password_hash FROM km_users WHERE id=$1",[id])).rows[0]?.password_hash;
  if(!persisted||!(await bcrypt.compare(password,persisted)))throw Error("PASSWORD_VERIFY_FAILED");
  await c.query("CREATE TABLE IF NOT EXISTS km_admin_member_audit(id UUID PRIMARY KEY,admin_id UUID NOT NULL REFERENCES km_users(id),member_id UUID NOT NULL REFERENCES km_users(id),action TEXT NOT NULL,detail JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())");
  await c.query("INSERT INTO km_admin_member_audit(id,admin_id,member_id,action,detail) VALUES($1,$2,$3,'PASSWORD_RESET',$4::jsonb)",[randomUUID(),admin.id,id,JSON.stringify({method:chosenPassword===undefined?"ADMIN_RANDOM_TEMP_PASSWORD":"ADMIN_CHOSEN_NEW_PASSWORD",member:target.rows[0].username})]);
  await c.query("COMMIT");
  await clearThrottle("login-fail-v2",target.rows[0].username.toLowerCase()).catch(()=>{});
  return NextResponse.json({ok:true,temporaryPassword:password},{headers:{"Cache-Control":"no-store","Pragma":"no-cache"}});
 }catch(e){await c.query("ROLLBACK");console.error("ADMIN_PASSWORD_RESET_FAILED",e instanceof Error?e.message:String(e));return NextResponse.json({error:"RESET_FAILED"},{status:503})}finally{c.release()}
}
