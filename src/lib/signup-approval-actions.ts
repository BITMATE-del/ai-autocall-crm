import {NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {database,currentUser,unseal} from "@/lib/auth";
import {actorFor,type Actor} from "@/lib/org-access";
import {ensureSignupApprovalSchema} from "@/lib/signup-approval";
import {ensureMemberActivity} from "@/lib/member-activity";
const fail=(error:string,status=400)=>NextResponse.json({error},{status});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function operator(kind:"hq"|"partner"){
 const user=await currentUser();if(!user?.id)return null;
 const actor=await actorFor(user.id);
 if(!actor?.active)return null;
 if(kind==="hq"&&actor.role!=="ADMIN")return null;
 if(kind==="partner"&&(actor.role==="ADMIN"||!actor.org))return null;
 return {user,actor};
}
function scopeCondition(actor:Actor,alias="ma",from=2){
 if(actor.role==="ADMIN")return {sql:"TRUE",args:[] as string[]};
 if(actor.role==="AGENT")return {sql:`${alias}.agent_id=$${from}`,args:[actor.id]};
 return {sql:`${alias}.sub_hq_id=$${from}`,args:[actor.org!]};
}
export async function listSignupApprovals(req:Request,kind:"hq"|"partner"){
 const authorized=await operator(kind).catch(()=>null);
 if(!authorized)return fail("FORBIDDEN",403);
 try{
  await ensureSignupApprovalSchema();
  const detailId=new URL(req.url).searchParams.get("userId");
  if(detailId!==null){
   if(!uuid.test(detailId))return fail("INVALID_MEMBER_ID",400);
   await ensureMemberActivity();
   const actor=authorized.actor;
   const scope=scopeCondition(actor,"ma",2);
   const details=await database().query(`SELECT a.user_id,a.status,a.created_at,u.username,p.legal_name,p.birth_date,
    p.phone_ciphertext,p.referral,p.bank,p.account_ciphertext,p.securities_account_ciphertext,p.securities_broker,p.account_holder,p.bank_verified,
    a.signup_ip,activity.last_ip AS recent_ip,activity.last_seen_at,
    ma.organization_id,org.name AS organization_name,agent.username AS agent_username,
    suborg.name AS sub_hq_name
    FROM km_signup_approvals a
    JOIN km_users u ON u.id=a.user_id
    JOIN km_member_attributions ma ON ma.user_id=a.user_id
    JOIN km_member_profiles p ON p.user_id=a.user_id
    LEFT JOIN km_organizations org ON org.id=ma.organization_id
    LEFT JOIN km_users agent ON agent.id=ma.agent_id
    LEFT JOIN km_organizations suborg ON suborg.id=ma.sub_hq_id
    LEFT JOIN km_member_activity_state activity ON activity.user_id=a.user_id
    WHERE a.user_id=$1 AND ${scope.sql} LIMIT 1`,[detailId,...scope.args]);
   const row=details.rows[0];
   if(!row)return fail("NOT_FOUND",404);
   // Sensitive fields are decrypted only after the server has enforced organization scope.
   let phone:string,account:string,securitiesAccount:string|null=null;
   try{phone=unseal(row.phone_ciphertext);account=unseal(row.account_ciphertext);securitiesAccount=row.securities_account_ciphertext?unseal(row.securities_account_ciphertext):null}catch{
    return fail("PROFILE_DECRYPT_UNAVAILABLE",503);
   }
   return NextResponse.json({application:{
    user_id:row.user_id,username:row.username,status:row.status,created_at:row.created_at,
    legal_name:row.legal_name,birth_date:row.birth_date,phone,referral:row.referral,
    bank:row.bank,account,securitiesAccount,securitiesBroker:row.securities_broker||null,account_holder:row.account_holder,bank_verified:row.bank_verified,
    organization_name:row.organization_name,agent_username:row.agent_username,sub_hq_name:row.sub_hq_name,
    signup_ip:row.signup_ip||null,recent_ip:row.recent_ip||null,last_seen_at:row.last_seen_at||null
   }},{headers:{"Cache-Control":"no-store, private","Pragma":"no-cache"}});
  }
  const filter=new URL(req.url).searchParams.get("status")||"PENDING";
  if(!["PENDING","APPROVED","REJECTED","ALL"].includes(filter))return fail("INVALID_STATUS",400);
  const search=(new URL(req.url).searchParams.get("q")||"").trim().slice(0,60);
  const scope=scopeCondition(authorized.actor);
  const args:any[]=[filter,...scope.args,search];
  const searchParam=args.length;
  const result=await database().query(`SELECT a.user_id,a.status,a.created_at,a.decided_at,a.decision_note,u.username,
   p.legal_name,ma.agent_id,ma.sub_hq_id,ma.organization_id,org.name AS organization_name,
   d.username AS decided_by_username
   FROM km_signup_approvals a
   JOIN km_users u ON u.id=a.user_id
   JOIN km_member_attributions ma ON ma.user_id=a.user_id
   LEFT JOIN km_member_profiles p ON p.user_id=a.user_id
   LEFT JOIN km_organizations org ON org.id=ma.organization_id
   LEFT JOIN km_users d ON d.id=a.decided_by
   WHERE ($1='ALL' OR a.status=$1) AND ${scope.sql}
     AND ($${searchParam}='' OR u.username ILIKE '%'||$${searchParam}||'%' OR p.legal_name ILIKE '%'||$${searchParam}||'%')
   ORDER BY CASE WHEN a.status='PENDING' THEN 0 ELSE 1 END,a.created_at DESC LIMIT 200`,args);
  return NextResponse.json({requests:result.rows},{headers:{"Cache-Control":"no-store"}});
 }catch(e){console.error("SIGNUP_APPROVAL_LIST_FAILED",e instanceof Error?e.message:String(e));return fail("APPROVAL_LIST_UNAVAILABLE",503)}
}
export async function decideSignupApproval(req:Request,kind:"hq"|"partner"){
 const authorized=await operator(kind).catch(()=>null);
 if(!authorized)return fail("FORBIDDEN",403);
 const origin=req.headers.get("origin");
 const host=(req.headers.get("x-forwarded-host")||req.headers.get("host")||new URL(req.url).host).split(",")[0].trim();
 try{if(!origin||new URL(origin).host!==host)return fail("INVALID_ORIGIN",403)}catch{return fail("INVALID_ORIGIN",403)}
 const body=await req.json().catch(()=>null);
 const userId=String(body?.userId||"");
 const decision=String(body?.decision||"");
 const note=String(body?.note||"").trim();
 if(!uuid.test(userId)||!["APPROVED","REJECTED"].includes(decision)||note.length>300)return fail("INVALID_INPUT");
 if(decision==="REJECTED"&&note.length<5)return fail("REJECTION_REASON_REQUIRED");
 try{
  await ensureSignupApprovalSchema();
  const c=await database().connect();
  try{
   await c.query("BEGIN");
   // Organization attribution locked before decision: prevents approval after concurrent reassignment.
   const ownership=(await c.query("SELECT agent_id,sub_hq_id FROM km_member_attributions WHERE user_id=$1 FOR SHARE",[userId])).rows[0];
   if(!ownership){await c.query("ROLLBACK");return fail("MEMBER_NOT_FOUND",404)}
   const actor=authorized.actor;
   if(actor.role==="AGENT"&&ownership.agent_id!==actor.id||actor.role==="SUB_HQ"&&ownership.sub_hq_id!==actor.org){
    await c.query("ROLLBACK");return fail("OUT_OF_SCOPE",403);
   }
   const before=(await c.query("SELECT status FROM km_signup_approvals WHERE user_id=$1 FOR UPDATE",[userId])).rows[0];
   if(!before){await c.query("ROLLBACK");return fail("NOT_AN_APPLICATION",404)}
   if(before.status!=="PENDING"){await c.query("ROLLBACK");return fail("ALREADY_DECIDED",409)}
   await c.query("UPDATE km_signup_approvals SET status=$2,decided_at=NOW(),decided_by=$3,decision_note=$4 WHERE user_id=$1",[userId,decision,authorized.user.id,note||null]);
   await c.query("INSERT INTO km_signup_approval_audit(id,user_id,actor_id,before_status,after_status,note) VALUES($1,$2,$3,'PENDING',$4,$5)",[randomUUID(),userId,authorized.user.id,decision,note||null]);
   await c.query("COMMIT");
   return NextResponse.json({ok:true,status:decision,userId});
  }catch(e){await c.query("ROLLBACK").catch(()=>{});throw e}finally{c.release()}
 }catch(e){console.error("SIGNUP_APPROVAL_DECISION_FAILED",e instanceof Error?e.message:String(e));return fail("APPROVAL_CHANGE_FAILED",503)}
}
