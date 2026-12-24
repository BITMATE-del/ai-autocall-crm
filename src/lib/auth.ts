import {Pool} from "pg";
import bcrypt from "bcryptjs";
import {SignJWT,jwtVerify} from "jose";
import {cookies} from "next/headers";
import {createCipheriv,createDecipheriv,createHash,randomBytes} from "node:crypto";

const secret=()=>{const v=process.env.SESSION_SECRET;if(!v||v.length<32)throw new Error("Session config missing");return new TextEncoder().encode(v)};
const keyFor=(v:string|undefined)=>{if(!v||v.length<32)throw new Error("Encryption config missing");return createHash("sha256").update(v).digest()};
const cipherKey=()=>keyFor(process.env.ACCOUNT_ENCRYPTION_KEY_V2||process.env.ACCOUNT_ENCRYPTION_KEY);
export function seal(data:string){const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",cipherKey(),iv);const body=Buffer.concat([cipher.update(data,"utf8"),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),body]).toString("base64")}
export function unseal(value:string){const data=Buffer.from(value,"base64");if(data.length<29)throw new Error("INVALID_ENCRYPTED_VALUE");const candidates=[process.env.ACCOUNT_ENCRYPTION_KEY_V2,process.env.ACCOUNT_ENCRYPTION_KEY].filter((v):v is string=>!!v&&v.length>=32);for(const secret of candidates){try{const decipher=createDecipheriv("aes-256-gcm",keyFor(secret),data.subarray(0,12));decipher.setAuthTag(data.subarray(12,28));return Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]).toString("utf8")}catch{}}throw new Error("DECRYPT_FAILED")}
let pool:Pool|undefined;export function database(){const url=process.env.DATABASE_URL||process.env.database_DATABASE_URL;if(!url)throw new Error("Database config missing");return pool??(pool=new Pool({connectionString:url,max:6,connectionTimeoutMillis:3500,statement_timeout:4000,query_timeout:5000,idleTimeoutMillis:15000}))}
let started:Promise<void>|undefined;
export async function init(){if(!started)started=(async()=>{await database().query("CREATE TABLE IF NOT EXISTS km_users(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),email TEXT NOT NULL UNIQUE,username TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())");await database().query("CREATE TABLE IF NOT EXISTS km_member_profiles(user_id UUID PRIMARY KEY REFERENCES km_users(id) ON DELETE CASCADE,legal_name TEXT NOT NULL,birth_date DATE NOT NULL,phone_ciphertext TEXT NOT NULL,referral TEXT,bank TEXT NOT NULL,account_ciphertext TEXT NOT NULL,account_holder TEXT NOT NULL,bank_verified BOOLEAN NOT NULL DEFAULT FALSE,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())");await database().query("ALTER TABLE km_member_profiles ADD COLUMN IF NOT EXISTS securities_account_ciphertext TEXT");await database().query("ALTER TABLE km_member_profiles ADD COLUMN IF NOT EXISTS securities_broker TEXT")})().catch(e=>{started=undefined;throw e});await started}
export type Signup={signupIp?:string|null;username:string;password:string;legalName:string;birthDate:string;phone:string;referral:string;bank:string;account:string};
export async function register(input:Signup){if(!input.referral?.trim()||input.referral.trim().length<2||input.referral.trim().length>40)throw Object.assign(new Error("INVALID_REFERRAL"),{code:"INVALID_REFERRAL"});await init();await (await import("@/lib/ensure-organizations")).ensureOrganizationSchema();await (await import("@/lib/signup-approval")).ensureSignupApprovalSchema();const passwordHash=await bcrypt.hash(input.password,12),phone=seal(input.phone),account=seal(input.account);const client=await database().connect();try{await client.query("BEGIN");const r=await client.query("INSERT INTO km_users(email,username,password_hash) VALUES($1,$2,$3) RETURNING id,username",[input.username.toLowerCase()+"@local.kmarkets.invalid",input.username,passwordHash]);const u=r.rows[0];await client.query("INSERT INTO km_member_profiles(user_id,legal_name,birth_date,phone_ciphertext,referral,bank,account_ciphertext,account_holder,securities_account_ciphertext,securities_broker) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",[u.id,input.legalName,input.birthDate,phone,input.referral||null,input.bank,account,input.legalName,null,null]);const root="00000000-0000-4000-8000-000000000001";let assignment:{org:string;agent:string|null;subhq:string|null;code:string|null}={org:root,agent:null,subhq:null,code:null};
if(input.referral){const code=(await client.query("SELECT c.id,c.agent_id,c.organization_id,c.status,o.parent_id,o.type,o.status AS org_status,p.type AS parent_type,p.status AS parent_status,m.status AS agent_status,ar.role AS hq_admin_role FROM km_referral_codes c JOIN km_organizations o ON o.id=c.organization_id LEFT JOIN km_organization_members m ON m.user_id=c.agent_id LEFT JOIN km_admin_roles ar ON ar.user_id=c.agent_id LEFT JOIN km_organizations p ON p.id=o.parent_id WHERE upper(c.code)=upper($1) FOR SHARE OF c",[input.referral])).rows[0];if(!code||code.status!=="ACTIVE"||code.org_status!=="ACTIVE"||(code.type==="AGENT"&&(!code.agent_id||code.agent_status!=="ACTIVE"))||(code.parent_status&&code.parent_status!=="ACTIVE")||(code.type==="HQ"&&(!code.hq_admin_role||code.organization_id!==root))||!["HQ","SUB_HQ","AGENT"].includes(code.type)){throw Object.assign(new Error("INVALID_REFERRAL"),{code:"INVALID_REFERRAL"})}assignment={org:code.organization_id,agent:code.type==="AGENT"?code.agent_id:null,subhq:code.type==="SUB_HQ"?code.organization_id:code.parent_type==="SUB_HQ"?code.parent_id:null,code:code.id}}
await client.query("INSERT INTO km_member_attributions(user_id,agent_id,sub_hq_id,organization_id,referral_code_id) VALUES($1,$2,$3,$4,$5)",[u.id,assignment.agent,assignment.subhq,assignment.org,assignment.code]);await client.query("INSERT INTO km_member_attribution_history(user_id,previous_org,next_org,reason) VALUES($1,NULL,$2,$3)",[u.id,assignment.org,assignment.code?"SIGNUP_REFERRAL":"DIRECT_SIGNUP"]);
await client.query("INSERT INTO km_signup_approvals(user_id,status,signup_ip) VALUES($1,'PENDING',$2)",[u.id,input.signupIp||null]);await client.query("COMMIT");return u}catch(e){await client.query("ROLLBACK");throw e}finally{client.release()}}
export async function authenticate(username:string,password:string){await init();const r=await database().query("SELECT id,username,password_hash FROM km_users WHERE lower(username)=lower($1) ORDER BY CASE WHEN username=$1 THEN 0 ELSE 1 END LIMIT 1",[username]);const u=r.rows[0];if(!u||!(await bcrypt.compare(password,u.password_hash)))return null;await (await import("@/lib/signup-approval")).ensureSignupApprovalSchema();const approval=await database().query("SELECT status FROM km_signup_approvals WHERE user_id=$1",[u.id]);if(approval.rows[0]?.status==="PENDING"){const repaired=await (await import("@/lib/signup-approval")).repairErroneousPendingApproval(u.id);if(!repaired)throw Error("SIGNUP_APPROVAL_PENDING")}if(approval.rows[0]?.status==="REJECTED")throw Error("SIGNUP_APPROVAL_REJECTED");const check=await database().query("SELECT login_blocked FROM km_member_restrictions WHERE user_id=$1",[u.id]).catch(e=>{if((e as {code?:string}).code==="42P01")return {rows:[]};throw e});if(check.rows[0]?.login_blocked)throw Error("ACCOUNT_LOGIN_BLOCKED");return {id:u.id,username:u.username}}
export async function createSession(u:{id:string;username:string},adminConsole=false){const token=await new SignJWT({username:u.username,adminConsole}).setProtectedHeader({alg:"HS256"}).setSubject(u.id).setIssuedAt().setExpirationTime("7d").sign(secret());(await cookies()).set("km_session",token,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:604800})}
export async function currentUser(){try{const token=(await cookies()).get("km_session")?.value;if(!token)return null;const {payload}=await jwtVerify(token,secret());await (await import("@/lib/signup-approval")).ensureSignupApprovalSchema();const approval=await database().query("SELECT status FROM km_signup_approvals WHERE user_id=$1",[payload.sub]);if(approval.rowCount&&approval.rows[0]?.status!=="APPROVED")return null;const blocked=await database().query("SELECT login_blocked FROM km_member_restrictions WHERE user_id=$1",[payload.sub]).catch(e=>{if((e as {code?:string}).code==="42P01")return {rows:[]};throw e});if(blocked.rows[0]?.login_blocked)return null;return {id:payload.sub,username:String(payload.username||"")}}catch{return null}}
export async function logout(){(await cookies()).delete("km_session")}

/** Shared PostgreSQL-backed throttling across all Railway instances. */
export async function throttle(scope:string,identifier:string,limit:number,windowSeconds:number){
 await init();
 await database().query("CREATE TABLE IF NOT EXISTS km_auth_rate_limits(key_hash TEXT PRIMARY KEY,attempts INTEGER NOT NULL DEFAULT 0,reset_at TIMESTAMPTZ NOT NULL)");
 const digest=createHash("sha256").update(scope+":"+identifier).digest("hex");
 const result=await database().query(
 "INSERT INTO km_auth_rate_limits(key_hash,attempts,reset_at) VALUES($1,1,NOW()+($2 * INTERVAL '1 second')) ON CONFLICT(key_hash) DO UPDATE SET attempts=CASE WHEN km_auth_rate_limits.reset_at<=NOW() THEN 1 ELSE km_auth_rate_limits.attempts+1 END,reset_at=CASE WHEN km_auth_rate_limits.reset_at<=NOW() THEN NOW()+($2 * INTERVAL '1 second') ELSE km_auth_rate_limits.reset_at END RETURNING attempts,EXTRACT(EPOCH FROM (reset_at-NOW())) AS wait",
 [digest,windowSeconds]);
 return {allowed:Number(result.rows[0].attempts)<=limit,retryAfter:Math.max(1,Math.ceil(Number(result.rows[0].wait)))};
}

/** Non-mutating failure quota lookup. Successful requests never consume an attempt. */
export async function throttleStatus(scope:string,identifier:string,limit:number){
 await database().query("CREATE TABLE IF NOT EXISTS km_auth_rate_limits(key_hash TEXT PRIMARY KEY,attempts INTEGER NOT NULL DEFAULT 0,reset_at TIMESTAMPTZ NOT NULL)");
 const digest=createHash("sha256").update(scope+":"+identifier).digest("hex");
 const result=await database().query("SELECT attempts,EXTRACT(EPOCH FROM reset_at-NOW()) AS wait FROM km_auth_rate_limits WHERE key_hash=$1",[digest]);
 const x=result.rows[0];const wait=x?Number(x.wait):0;
 return {allowed:!x||wait<=0||Number(x.attempts)<limit,retryAfter:Math.max(1,Math.ceil(wait))};
}

/** Clear successful logins from the distributed failure counter. */
export async function clearThrottle(scope:string,identifier:string){
 const digest=createHash("sha256").update(scope+":"+identifier).digest("hex");
 await database().query("DELETE FROM km_auth_rate_limits WHERE key_hash=$1",[digest]);
}

/** One-time owner bootstrap. The password stays only in Railway variables, never in source. */
export async function bootstrapAdmin(password:string){
 const initial=process.env.KM_ADMIN_INITIAL_PASSWORD;
 if(!initial||initial.length<12||password!==initial)return;
 await init();
 const hash=await bcrypt.hash(password,12);
 const c=await database().connect();
 try{
  await c.query("BEGIN");
  await c.query("SELECT pg_advisory_xact_lock(82110512)");
  await c.query("CREATE TABLE IF NOT EXISTS km_admin_roles(user_id UUID PRIMARY KEY REFERENCES km_users(id),role TEXT NOT NULL DEFAULT 'SUPER_ADMIN',created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())");
  const existing=await c.query("SELECT id,password_hash FROM km_users WHERE lower(username)='admin' LIMIT 1");
  if(!existing.rowCount){
   const created=await c.query("INSERT INTO km_users(email,username,password_hash) VALUES($1,'admin',$2) RETURNING id",["admin@local.kmarkets.invalid",hash]);
   await c.query("INSERT INTO km_admin_roles(user_id) VALUES($1) ON CONFLICT DO NOTHING",[created.rows[0].id]);
  }else if(await bcrypt.compare(password,existing.rows[0].password_hash)){
   // Recover admin role only when the existing account's password matches the configured bootstrap credential.
   await c.query("INSERT INTO km_admin_roles(user_id) VALUES($1) ON CONFLICT DO NOTHING",[existing.rows[0].id]);
  }
  await c.query("COMMIT");
 }catch(e){await c.query("ROLLBACK");throw e}finally{c.release()}
}
/** One-time admin credential recovery, enabled only by a separate temporary server secret.
 * A used credential is stored as a digest and cannot be replayed, even if left in Vercel.
 */
export async function recoverAdminPassword(password:string){
 const reset=process.env.KM_ADMIN_RESET_PASSWORD;
 if(!reset||reset.length<12||password!==reset)return false;
 const digest=createHash("sha256").update("km-admin-reset:v1:"+reset).digest("hex");
 const c=await database().connect();
 try{
  await c.query("BEGIN");
  await c.query("SELECT pg_advisory_xact_lock(82110513)");
  await c.query("CREATE TABLE IF NOT EXISTS km_admin_password_reset_uses(token_hash TEXT PRIMARY KEY,used_at TIMESTAMPTZ NOT NULL DEFAULT NOW())");
  const user=(await c.query("SELECT id FROM km_users WHERE lower(username)='admin' LIMIT 1 FOR UPDATE")).rows[0];
  if(!user){await c.query("ROLLBACK");return false}
  const claimed=await c.query("INSERT INTO km_admin_password_reset_uses(token_hash) VALUES($1) ON CONFLICT DO NOTHING RETURNING token_hash",[digest]);
  if(!claimed.rowCount){await c.query("ROLLBACK");return false}
  const hash=await bcrypt.hash(password,12);
  await c.query("UPDATE km_users SET password_hash=$1 WHERE id=$2",[hash,user.id]);
  await c.query("CREATE TABLE IF NOT EXISTS km_admin_roles(user_id UUID PRIMARY KEY REFERENCES km_users(id),role TEXT NOT NULL DEFAULT 'SUPER_ADMIN',created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())");
  await c.query("INSERT INTO km_admin_roles(user_id) VALUES($1) ON CONFLICT DO NOTHING",[user.id]);
  await c.query("COMMIT");
  return true;
 }catch(e){await c.query("ROLLBACK").catch(()=>{});throw e}finally{c.release()}
}

export async function isAdmin(id:string|undefined){if(!id)return false;const allow=(process.env.KM_ADMIN_USER_IDS||"").split(",").map(x=>x.trim());if(allow.includes(id))return true;try{const r=await database().query("SELECT 1 FROM km_admin_roles WHERE user_id=$1 LIMIT 1",[id]);return !!r.rowCount}catch{return false}}

/** Verify a signed admin-login session locally; sensitive APIs still check the live DB role. */
export async function currentAdminSession(){try{const token=(await cookies()).get("km_session")?.value;if(!token)return null;const {payload}=await jwtVerify(token,secret());if(payload.adminConsole!==true||!payload.sub)return null;return {id:payload.sub,username:String(payload.username||"")}}catch{return null}}
