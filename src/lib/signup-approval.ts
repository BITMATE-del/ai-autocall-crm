import {database,init} from "@/lib/auth";
let ready:Promise<void>|undefined;
/** Only new signup applications have a row. Pre-existing users remain approved. */
export async function ensureSignupApprovalSchema(){
 if(!ready)ready=(async()=>{
  await init();
  await database().query(`CREATE TABLE IF NOT EXISTS km_signup_approvals(
   user_id UUID PRIMARY KEY REFERENCES km_users(id),
   status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),
   created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
   decided_at TIMESTAMPTZ,
   decided_by UUID REFERENCES km_users(id),
   decision_note TEXT
  )`);
  await database().query("CREATE INDEX IF NOT EXISTS km_signup_approvals_pending ON km_signup_approvals(status,created_at DESC)");
  await database().query(`CREATE TABLE IF NOT EXISTS km_signup_approval_audit(
   id UUID PRIMARY KEY, user_id UUID NOT NULL REFERENCES km_users(id),
   actor_id UUID NOT NULL REFERENCES km_users(id),
   before_status TEXT NOT NULL, after_status TEXT NOT NULL,
   note TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
 })().catch(e=>{ready=undefined;throw e});
 await ready;
}

/**
 * Repair only an impossible legacy PENDING state after password verification.
 * Older accounts which demonstrably logged in before approvals launched
 * were never supposed to require a new signup approval.
 * Previously approved accounts also cannot legitimately become PENDING
 * through the official approval API (which only permits PENDING -> final).
 * Do not touch new pending or rejected applications.
 */
export async function repairErroneousPendingApproval(userId:string){
 await ensureSignupApprovalSchema();
 const db=database();
 const legacyCutoff="2026-12-04T06:07:13.000Z";
 const hasActivity=(await db.query("SELECT to_regclass('public.km_member_activity_state') IS NOT NULL AS found")).rows[0]?.found===true;
 const result=await db.query(`
  UPDATE km_signup_approvals a
  SET status='APPROVED',decided_at=NOW(),decided_by=NULL,
      decision_note='SYSTEM_REPAIR: verified prior login or prior approved decision'
  FROM km_users u
  WHERE a.user_id=$1 AND a.user_id=u.id AND a.status='PENDING'
    AND (
      EXISTS (
        SELECT 1 FROM km_signup_approval_audit h
        WHERE h.user_id=a.user_id AND h.after_status='APPROVED'
          AND NOT EXISTS (
            SELECT 1 FROM km_signup_approval_audit newer
            WHERE newer.user_id=a.user_id AND newer.created_at>h.created_at
              AND newer.after_status='REJECTED'
          )
      )
      OR (
        $2::boolean AND u.created_at<$3::timestamptz
        AND EXISTS (
          SELECT 1 FROM km_member_activity_state s
          WHERE s.user_id=u.id AND s.last_login_at IS NOT NULL
        )
      )
    )
  RETURNING a.user_id`,[userId,hasActivity,legacyCutoff]).catch(e=>{
   // Old databases may not yet have an activity table.
   if((e as {code?:string}).code==="42P01")return {rows:[]};
   throw e;
  });
 if(result.rows.length)console.warn("LEGACY_SIGNUP_APPROVAL_REPAIRED",{userId});
 return result.rows.length>0;
}
