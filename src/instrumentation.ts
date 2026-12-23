/**
 * Temporary, read-only incident diagnosis for one reported account.
 * No balances, positions, grants, or other records are written.
 */
export async function register(){
 if(process.env.NEXT_RUNTIME!=="nodejs"||process.env.KM_SERVICE_MODE!=="admin")return;
 void (async()=>{
  const {database}=await import("@/lib/auth");
  const db=database();
  const user=(await db.query("SELECT id FROM km_users WHERE lower(username)=lower($1) LIMIT 1",["pkb5211"])).rows[0];
  if(!user){
   const summary=await db.query("SELECT current_database() AS db_name, COUNT(*)::int AS user_count FROM km_users");
   const candidates=await db.query("SELECT username FROM km_users WHERE username ILIKE $1 OR username ILIKE $2 ORDER BY username LIMIT 10",["%bkb%","%5211%"]);
   console.info("BIGWAVE_CANDIDATE_STOCK_DIAG",JSON.stringify({found:false,database:summary.rows[0]?.db_name,totalUsers:summary.rows[0]?.user_count,candidates:candidates.rows.map(x=>x.username)}));return
  }
  const positions=await db.query("SELECT symbol,qty::text,cost_krw::text FROM km_stock_positions WHERE user_id=$1 AND symbol IN ('0035S0','0035SO') ORDER BY symbol",[user.id]);
  const grants=await db.query("SELECT symbol,granted_qty::text,available_qty::text,unit_cost_krw::text,granted_at::text FROM km_stock_event_grants WHERE user_id=$1 AND symbol IN ('0035S0','0035SO') ORDER BY granted_at DESC LIMIT 20",[user.id]);
  const orders=await db.query("SELECT symbol,side,qty::text,price_krw::text,status,created_at::text FROM km_stock_internal_orders WHERE user_id=$1 AND symbol IN ('0035S0','0035SO') ORDER BY created_at DESC LIMIT 30",[user.id]);
  console.info("BIGWAVE_CANDIDATE_STOCK_DIAG",JSON.stringify({found:true,positions:positions.rows,grants:grants.rows,orders:orders.rows}));
 })().catch(e=>console.error("BIGWAVE_CANDIDATE_STOCK_DIAG_ERROR",e instanceof Error?e.message:"UNKNOWN"));
}
