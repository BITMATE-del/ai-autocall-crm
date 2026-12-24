import {database} from "@/lib/auth";
let setup:Promise<void>|undefined;
export async function ensureMemberActivity(){
 if(!setup)setup=(async()=>{
  await database().query(`CREATE TABLE IF NOT EXISTS km_member_activity_state(
    user_id UUID PRIMARY KEY REFERENCES km_users(id) ON DELETE CASCADE,
    last_login_at TIMESTAMPTZ,
    last_seen_at TIMESTAMPTZ,
    last_page TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await database().query("ALTER TABLE km_member_activity_state ADD COLUMN IF NOT EXISTS last_ip TEXT");
  await database().query(`CREATE TABLE IF NOT EXISTS km_member_activity_events(
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES km_users(id) ON DELETE CASCADE,
    event TEXT NOT NULL,
    context TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await database().query("CREATE INDEX IF NOT EXISTS km_activity_events_user_time ON km_member_activity_events(user_id,created_at DESC)");
 })().catch(e=>{setup=undefined;throw e});
 await setup;
}
export async function recordMemberLogin(userId:string,ip:string|null=null){
 await ensureMemberActivity();
 const db=database();
 await db.query(`INSERT INTO km_member_activity_state(user_id,last_login_at,last_seen_at,last_page,last_ip)
 VALUES($1,NOW(),NOW(),'LOGIN',$2)
 ON CONFLICT(user_id) DO UPDATE SET last_login_at=NOW(),last_seen_at=NOW(),last_page='LOGIN',last_ip=COALESCE(EXCLUDED.last_ip,km_member_activity_state.last_ip),updated_at=NOW()`,[userId,ip]);
 await db.query("INSERT INTO km_member_activity_events(user_id,event,context) VALUES($1,'LOGIN',NULL)",[userId]);
}
export async function recordMemberActivity(userId:string,page:string,ip:string|null=null){
 await ensureMemberActivity();
 // Record last-seen time accurately, but avoid an unbounded activity-event flood.
 const rows=await database().query(`INSERT INTO km_member_activity_state(user_id,last_seen_at,last_page,last_ip)
 VALUES($1,NOW(),$2,$3)
 ON CONFLICT(user_id) DO UPDATE SET last_seen_at=NOW(),last_page=$2,last_ip=COALESCE(EXCLUDED.last_ip,km_member_activity_state.last_ip),updated_at=NOW()
 WHERE km_member_activity_state.last_seen_at IS NULL OR km_member_activity_state.last_seen_at<NOW()-INTERVAL '2 minutes' OR km_member_activity_state.last_page IS DISTINCT FROM $2 OR ($3 IS NOT NULL AND km_member_activity_state.last_ip IS DISTINCT FROM $3)
 RETURNING user_id`,[userId,page,ip]);
 if(rows.rowCount)await database().query(`INSERT INTO km_member_activity_events(user_id,event,context)
 SELECT $1,'PAGE_VIEW',$2 WHERE NOT EXISTS(
 SELECT 1 FROM km_member_activity_events WHERE user_id=$1 AND event='PAGE_VIEW' AND context=$2 AND created_at>NOW()-INTERVAL '10 minutes')`,[userId,page]);
}
