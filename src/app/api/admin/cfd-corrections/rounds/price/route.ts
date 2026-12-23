import {NextRequest,NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {database,currentUser,isAdmin} from "@/lib/auth";
import {getCfdRound,type RoundDuration} from "@/lib/cfd-round";
import {ensureCFDRoundPriceCorrections} from "@/lib/cfd-round-price-correction";
export const dynamic="force-dynamic";
const reply=(error:string,status=400)=>NextResponse.json({error},{status,headers:{"Cache-Control":"no-store"}});
function session(date:string,duration:number,round:number){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||![3,5].includes(duration)||!Number.isInteger(round)||round<1||round>1440/duration)return null;
 const utc=Date.parse(date+"T00:00:00.000Z");
 if(!Number.isFinite(utc)||new Date(utc).toISOString().slice(0,10)!==date)return null;
 const expiry=utc-9*3600000+round*duration*60000;
 const value=getCfdRound(expiry-1,duration as RoundDuration);
 return value.day===date&&value.round===round?value:null;
}
const matchSymbol=(symbol:string)=>symbol==="NQ"?"(symbol=$1 OR symbol ~ '^NQ[FGHJKMNQUVXZ][0-9]{1,2}$')":"symbol=$1";
export async function GET(req:NextRequest){
 const u=await currentUser();if(!u?.id||!await isAdmin(u.id))return reply("FORBIDDEN",403);
 const sp=req.nextUrl.searchParams,date=sp.get("date")||"",symbol=(sp.get("symbol")||"").toUpperCase(),duration=Number(sp.get("duration")),round=Number(sp.get("round"));
 const s=session(date,duration,round);
 if(!s||!/^[A-Z0-9]{2,20}$/.test(symbol))return reply("INVALID_INPUT");
 try{
  await ensureCFDRoundPriceCorrections();
  const r=await database().query("SELECT exit_price,evidence_source,reason,updated_at FROM km_cfd_round_price_corrections WHERE symbol=$1 AND duration_minutes=$2 AND expires_at=$3",[symbol,duration,new Date(s.endsAt)]);
  return NextResponse.json({round:s,record:r.rows[0]||null},{headers:{"Cache-Control":"private,no-store"}});
 }catch(e){console.error("CFD_ROUND_PRICE_READ_FAILED",e instanceof Error?e.message:"UNKNOWN");return reply("CORRECTION_LOOKUP_FAILED",503)}
}
export async function POST(req:NextRequest){
 const u=await currentUser();if(!u?.id||!await isAdmin(u.id))return reply("FORBIDDEN",403);
 const role=await database().query("SELECT role FROM km_admin_roles WHERE user_id=$1",[u.id]);
 if(role.rows[0]?.role!=="SUPER_ADMIN")return reply("SUPER_ADMIN_REQUIRED",403);
 const origin=req.headers.get("origin"),hosts=new Set(["admin.hfm-cfd.co.kr","jay-sol-admin-production.up.railway.app"]);
 for(const h of ["host","x-forwarded-host"]){const v=req.headers.get(h)?.split(",")[0].trim().toLowerCase();if(v)hosts.add(v)}
 try{if(!origin||!hosts.has(new URL(origin).host.toLowerCase()))return reply("INVALID_ORIGIN",403)}catch{return reply("INVALID_ORIGIN",403)}
 const b=await req.json().catch(()=>null);
 const date=String(b?.date||""),symbol=String(b?.symbol||"").toUpperCase(),duration=Number(b?.duration),round=Number(b?.round);
 const price=Number(b?.exitPrice),source=String(b?.evidence||"").trim(),reason=String(b?.reason||"").trim(),dryRun=b?.dryRun===true;
 const s=session(date,duration,round);
 if(!s||!/^[A-Z0-9]{2,20}$/.test(symbol)||!Number.isFinite(price)||price<=0||price>1e9||Math.abs(price-Math.round(price*1e8)/1e8)>0.000000001||source.length<8||source.length>1000||reason.length<10||reason.length>2000)return reply("INVALID_INPUT");
 // A round may be selected, documented, and reviewed regardless of order count;
 // financial corrections only apply once the market's scheduled expiry has passed.
 if(s.endsAt>Date.now()-5000)return reply("ROUND_NOT_FINISHED",409);
 try{
  await ensureCFDRoundPriceCorrections();
  const c=await database().connect();
  try{
   await c.query("BEGIN");
   await c.query("SELECT pg_advisory_xact_lock(hashtext($1))",[symbol+":"+duration+":"+s.endsAt]);
   const prev=(await c.query("SELECT exit_price FROM km_cfd_round_price_corrections WHERE symbol=$1 AND duration_minutes=$2 AND expires_at=$3 FOR UPDATE",[symbol,duration,new Date(s.endsAt)])).rows[0];
   const rows=await c.query(`SELECT o.id,o.user_id,o.entry_price,o.direction,o.amount_krw,o.payout_krw,o.result
    FROM km_cfd_orders o WHERE (o.symbol=$1 OR ($1='NQ' AND o.symbol ~ '^NQ[FGHJKMNQUVXZ][0-9]{1,2}$'))
    AND o.duration_minutes=$2 AND o.expires_at=$3 AND o.status='SETTLED' ORDER BY o.id FOR UPDATE`,[symbol,duration,new Date(s.endsAt)]);
   if(rows.rows.length>3000){await c.query("ROLLBACK");return reply("ROUND_TOO_LARGE",409)}
   let delta=0;
   const adjustments:{id:string;userId:string;delta:number;result:string;payout:number}[]=[];
   const byMember=new Map<string,number>();
   for(const row of rows.rows){
    const entry=Number(row.entry_price),amount=Number(row.amount_krw),before=Number(row.payout_krw||0);
    if(!Number.isFinite(entry)||entry<=0||!Number.isSafeInteger(amount)||amount<=0||!Number.isSafeInteger(before)||!["UP","DOWN"].includes(row.direction)){await c.query("ROLLBACK");return reply("STORED_TRADE_INVALID",409)}
    const move=Math.sign(price-entry)*(row.direction==="UP"?1:-1);
    const outcome=move===0?"DRAW":move>0?"WIN":"LOSS",payout=outcome==="WIN"?Math.floor(amount*1.95):outcome==="DRAW"?amount:0,difference=payout-before;
    if(difference!==0||outcome!==row.result){
     adjustments.push({id:row.id,userId:row.user_id,delta:difference,result:outcome,payout});
     delta+=difference;byMember.set(row.user_id,(byMember.get(row.user_id)||0)+difference);
    }
   }
   if(!Number.isSafeInteger(delta)){await c.query("ROLLBACK");return reply("DELTA_OVERFLOW",409)}
   const balances=new Map<string,number>();
   for(const [member,change] of byMember){
    const r=await c.query("SELECT balance FROM km_krw_wallets WHERE user_id=$1 FOR UPDATE",[member]);
    if(!r.rowCount||Number(r.rows[0].balance)+change<0){await c.query("ROLLBACK");return reply("INSUFFICIENT_WALLET_BALANCE",409)}
    balances.set(member,Number(r.rows[0].balance)+change);
   }
   if(dryRun){await c.query("ROLLBACK");return NextResponse.json({ok:true,matched:rows.rows.length,affected:adjustments.length,deltaKrw:delta,oldPrice:prev?.exit_price||null,newPrice:price,round:s.round},{headers:{"Cache-Control":"no-store"}})}
   await c.query(`INSERT INTO km_cfd_round_price_corrections(symbol,duration_minutes,expires_at,exit_price,evidence_source,reason,updated_by)
     VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(symbol,duration_minutes,expires_at)
     DO UPDATE SET exit_price=EXCLUDED.exit_price,evidence_source=EXCLUDED.evidence_source,reason=EXCLUDED.reason,updated_by=EXCLUDED.updated_by,updated_at=NOW()`,
    [symbol,duration,new Date(s.endsAt),price,source,reason,u.id]);
   const eventId=randomUUID();
   for(const [member,balance] of balances)await c.query("UPDATE km_krw_wallets SET balance=$2,updated_at=NOW() WHERE user_id=$1",[member,balance]);
   for(const row of adjustments){
    await c.query("UPDATE km_cfd_orders SET result=$2,payout_krw=$3,exit_price=$4 WHERE id=$1",[row.id,row.result,row.payout,price]);
    if(row.delta!==0)await c.query("INSERT INTO km_krw_ledger(id,user_id,order_id,kind,delta_krw) VALUES($1,$2,$3,$4,$5)",[randomUUID(),row.userId,row.id,"CFD_ROUND_CORRECTION_"+eventId,row.delta]);
   }
   await c.query("INSERT INTO km_cfd_round_price_correction_audit(id,symbol,duration_minutes,expires_at,actor_id,old_price,new_price,evidence_source,reason,affected_orders,total_delta_krw) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
     [eventId,symbol,duration,new Date(s.endsAt),u.id,prev?.exit_price?String(prev.exit_price):null,String(price),source,reason,adjustments.length,delta]);
   await c.query("COMMIT");
   return NextResponse.json({ok:true,matched:rows.rowCount,affected:adjustments.length,deltaKrw:delta,recorded:true},{headers:{"Cache-Control":"no-store"}});
  }catch(e){await c.query("ROLLBACK").catch(()=>{});throw e}finally{c.release()}
 }catch(e){console.error("CFD_ROUND_PRICE_WRITE_FAILED",e instanceof Error?e.message:"UNKNOWN");return reply("CORRECTION_SAVE_FAILED",503)}
}
