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
