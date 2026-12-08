import {database} from "@/lib/auth";
let setup:Promise<void>|undefined;
export async function ensureFundingVisibility(){
 if(!setup)setup=(async()=>{
  await database().query(`CREATE TABLE IF NOT EXISTS km_funding_admin_visibility(
   request_id UUID PRIMARY KEY REFERENCES km_funding_requests(id) ON DELETE RESTRICT,
   hidden BOOLEAN NOT NULL DEFAULT TRUE,
   changed_by UUID NOT NULL REFERENCES km_users(id),
   reason TEXT NOT NULL,
   changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await database().query(`CREATE TABLE IF NOT EXISTS km_funding_admin_visibility_audit(
   id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
   request_id UUID NOT NULL REFERENCES km_funding_requests(id) ON DELETE RESTRICT,
   actor_id UUID NOT NULL REFERENCES km_users(id),
   action TEXT NOT NULL CHECK(action IN ('HIDE','RESTORE')),
   reason TEXT NOT NULL,
   created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await database().query("CREATE INDEX IF NOT EXISTS km_funding_admin_visibility_audit_time ON km_funding_admin_visibility_audit(request_id,created_at DESC)");
 })().catch(e=>{setup=undefined;throw e});
 await setup;
}
