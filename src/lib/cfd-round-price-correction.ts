/**
 * One verified closing price per completed KST round, independent of whether any member ordered.
 * Operator-entered correction keeps evidence and immutable event records. Never creates trades.
 */
import {database} from "@/lib/auth";
export async function ensureCFDRoundPriceCorrections(){
 await database().query(`CREATE TABLE IF NOT EXISTS km_cfd_round_price_corrections(
  symbol TEXT NOT NULL, duration_minutes INTEGER NOT NULL CHECK(duration_minutes IN (3,5)),
  expires_at TIMESTAMPTZ NOT NULL, exit_price NUMERIC(24,10) NOT NULL CHECK(exit_price>0),
  evidence_source TEXT NOT NULL, reason TEXT NOT NULL, updated_by UUID NOT NULL REFERENCES km_users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(symbol,duration_minutes,expires_at))`);
 await database().query(`CREATE TABLE IF NOT EXISTS km_cfd_round_price_correction_audit(
  id UUID PRIMARY KEY, symbol TEXT NOT NULL,duration_minutes INTEGER NOT NULL,expires_at TIMESTAMPTZ NOT NULL,
  actor_id UUID NOT NULL REFERENCES km_users(id), old_price TEXT,new_price TEXT NOT NULL,
  evidence_source TEXT NOT NULL,reason TEXT NOT NULL, affected_orders INT NOT NULL,
  total_delta_krw BIGINT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
}
export async function correctedRoundPrice(client:{query:(sql:string,params?:unknown[])=>Promise<{rows:any[]}>},symbol:string,duration:number,expiry:Date){
 const r=await client.query(`SELECT exit_price,evidence_source FROM km_cfd_round_price_corrections
  WHERE (symbol=$1 OR (symbol='NQ' AND $1 ~ '^NQ[FGHJKMNQUVXZ][0-9]{1,2}$'))
  AND duration_minutes=$2 AND expires_at=$3 ORDER BY CASE WHEN symbol=$1 THEN 0 ELSE 1 END LIMIT 1`,[symbol,duration,expiry]);
 const row=r.rows[0],price=Number(row?.exit_price);
 return Number.isFinite(price)&&price>0?{price,source:String(row.evidence_source||"ROUND_CORRECTION")}:null;
}
