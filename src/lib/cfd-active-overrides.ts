import {cfdDurationMs} from "@/lib/cfd-duration";
import {database} from "@/lib/auth";
export async function ensureCFDActiveOverrides(){
 await database().query(`CREATE TABLE IF NOT EXISTS km_cfd_active_overrides(
 order_id UUID PRIMARY KEY REFERENCES km_cfd_orders(id),
 override_value TEXT NOT NULL CHECK(override_value IN ('WIN','LOSS','VOID')),
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 5 AND 2000),
 admin_id UUID NOT NULL REFERENCES km_users(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
 )`);
 await database().query(`CREATE TABLE IF NOT EXISTS km_cfd_override_audit(
 id UUID PRIMARY KEY,order_id UUID NOT NULL REFERENCES km_cfd_orders(id),
 admin_id UUID NOT NULL REFERENCES km_users(id),
 previous_value TEXT,new_value TEXT NOT NULL,reason TEXT NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
 await database().query(`CREATE TABLE IF NOT EXISTS km_cfd_round_overrides(
  symbol TEXT NOT NULL,duration_minutes INTEGER NOT NULL CHECK(duration_minutes IN (3,5)),
  expires_at TIMESTAMPTZ NOT NULL,outcome TEXT NOT NULL CHECK(outcome IN ('UP','DOWN','VOID')),
  reason TEXT NOT NULL CHECK(length(reason) BETWEEN 5 AND 2000),
  admin_id UUID NOT NULL REFERENCES km_users(id),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(symbol,duration_minutes,expires_at))`);
 await database().query(`CREATE TABLE IF NOT EXISTS km_cfd_round_override_audit(
  id UUID PRIMARY KEY,symbol TEXT NOT NULL,duration_minutes INTEGER NOT NULL,expires_at TIMESTAMPTZ NOT NULL,
  admin_id UUID NOT NULL REFERENCES km_users(id),previous_value TEXT,new_value TEXT NOT NULL,reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
}
export async function getActiveSettlementDecision(client:{query:(sql:string,params?:unknown[])=>Promise<{rows:any[]}>},trade:{id:string;symbol:string;direction:string;expires_at:string;duration_minutes:number;amount_krw:string},verified:{result:string;payout:number;source:string}){
 const r=await client.query("SELECT override_value,reason,admin_id FROM km_cfd_active_overrides WHERE order_id=$1",[trade.id]);
 let desired=r.rows[0]?.override_value as string|undefined;
 let overrideReason=r.rows[0]?.reason as string|undefined;
 let overrideAdminId=r.rows[0]?.admin_id as string|undefined;
 let sourceKind="ORDER_OVERRIDE";
 if(!desired){
  const product=/^NQ[FGHJKMNQUVXZ][0-9]{1,2}$/.test(trade.symbol)?"NQ":trade.symbol;
  const round=await client.query("SELECT outcome,reason,admin_id FROM km_cfd_round_overrides WHERE symbol=$1 AND duration_minutes=$2 AND expires_at=$3",[product,Number(trade.duration_minutes),trade.expires_at]);
  const outcome=round.rows[0]?.outcome as string|undefined;
  if(outcome){
   desired=outcome==="VOID"?"VOID":trade.direction===outcome?"WIN":"LOSS";
   overrideReason=round.rows[0]?.reason;
   overrideAdminId=round.rows[0]?.admin_id;
   sourceKind="ROUND_OVERRIDE";
  }
 }
 if(!desired)return {...verified,applied:"AUTO",warning:null};
 if(desired==="VOID"){
  const exists=await client.query("SELECT to_regclass('public.km_cfd_verified_incidents') AS table_name");
  if(!exists.rows[0]?.table_name)return {...verified,applied:"AUTO",warning:"VOID_EVIDENCE_UNAVAILABLE"};
  const proof=await client.query("SELECT id FROM km_cfd_verified_incidents WHERE symbol=$1 AND reviewed_at IS NOT NULL AND start_at<=$2 AND end_at>=$3 LIMIT 1",[trade.symbol,new Date(new Date(trade.expires_at).getTime()-cfdDurationMs(Number(trade.duration_minutes||3))),trade.expires_at]);
  if(proof.rows.length)return {...verified,result:"VOID",payout:Number(trade.amount_krw),applied:"VOID",source:"VERIFIED_INCIDENT:"+proof.rows[0].id,warning:null};
  return {...verified,applied:"AUTO",warning:"VOID_EVIDENCE_UNAVAILABLE"};
 }
 if(desired!=="WIN"&&desired!=="LOSS")return {...verified,applied:"AUTO",warning:"INVALID_OVERRIDE"};
 const amount=Number(trade.amount_krw);
 if(!Number.isSafeInteger(amount)||amount<=0)throw Error("INVALID_OVERRIDE_AMOUNT");
 const payout=desired==="WIN"?Math.floor(amount*1.95):0;
 if(!Number.isSafeInteger(payout))throw Error("INVALID_OVERRIDE_PAYOUT");
 return {...verified,result:desired,payout,applied:desired,autoResult:verified.result,autoPayout:verified.payout,overrideReason,overrideAdminId,source:sourceKind,warning:desired===verified.result?null:"ADMIN_RESULT_DIFFERS_FROM_MARKET"};
}
