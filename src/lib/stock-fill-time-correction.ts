import {database} from "@/lib/auth";
let ready:Promise<void>|undefined;
/** Append-only display corrections. Never updates matching, settlement or original fill records. */
export async function ensureStockFillTimeCorrectionSchema(){
 if(!ready)ready=(async()=>{
  await database().query(`CREATE TABLE IF NOT EXISTS km_stock_fill_time_corrections(
   id UUID PRIMARY KEY,
   order_id UUID NOT NULL REFERENCES km_stock_internal_orders(id),
   actor_id UUID NOT NULL REFERENCES km_users(id),
   corrected_at TIMESTAMPTZ NOT NULL,
   reason TEXT NOT NULL CHECK(char_length(reason) BETWEEN 10 AND 500),
   created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await database().query("CREATE INDEX IF NOT EXISTS km_stock_fill_time_corrections_latest ON km_stock_fill_time_corrections(order_id,created_at DESC,id DESC)");
 })().catch(e=>{ready=undefined;throw e});
 await ready;
}
