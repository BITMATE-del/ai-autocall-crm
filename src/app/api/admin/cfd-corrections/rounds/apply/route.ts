import {NextRequest,NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {currentUser,database,isAdmin} from "@/lib/auth";
import {ensureCFDActiveOverrides} from "@/lib/cfd-active-overrides";
import {getCfdRound,type RoundDuration} from "@/lib/cfd-round";
export const dynamic="force-dynamic";
function fail(code:string,status=400){return NextResponse.json({error:code},{status,headers:{"Cache-Control":"no-store"}})}
export async function POST(req:NextRequest){
 const user=await currentUser();if(!user?.id||!(await isAdmin(user.id)))return fail("FORBIDDEN",403);
 const role=(await database().query("SELECT role FROM km_admin_roles WHERE user_id=$1",[user.id])).rows[0]?.role;
 if(role!=="SUPER_ADMIN")return fail("SUPER_ADMIN_REQUIRED",403);
 const origin=req.headers.get("origin"),hosts=new Set(["admin.hfm-cfd.co.kr","jay-sol-admin-production.up.railway.app"]);
 for(const h of ["host","x-forwarded-host"]){const v=req.headers.get(h)?.split(",")[0].trim().toLowerCase();if(v)hosts.add(v)}
 try{if(!origin||!hosts.has(new URL(origin).host.toLowerCase()))return fail("INVALID_ORIGIN",403)}catch{return fail("INVALID_ORIGIN",403)}
 const body=await req.json().catch(()=>null);
 const date=String(body?.date||""),symbol=String(body?.symbol||"").toUpperCase(),duration=Number(body?.duration),round=Number(body?.round),
  direction=String(body?.direction||""),reason=String(body?.reason||"").trim(),dryRun=body?.dryRun===true;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^([A-Z0-9]{2,20})$/.test(symbol)||![3,5].includes(duration)||!Number.isInteger(round)||round<1||round>1440/duration||!["AUTO","UP","DOWN","VOID"].includes(direction)||reason.length<5||reason.length>2000)return fail("INVALID_INPUT");
 const day=Date.parse(date+"T00:00:00.000Z");
 if(!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==date)return fail("INVALID_DATE");
 const expiresAt=day-9*3600000+round*duration*60000;
 const session=getCfdRound(expiresAt-1,duration as RoundDuration);
 if(session.day!==date||session.round!==round)return fail("INVALID_ROUND");
 try{
  await ensureCFDActiveOverrides();
  const c=await database().connect();try{
   await c.query("BEGIN");
   const existing=(await c.query("SELECT outcome,reason FROM km_cfd_round_overrides WHERE symbol=$1 AND duration_minutes=$2 AND expires_at=$3 FOR UPDATE",[symbol,duration,new Date(expiresAt)])).rows[0];
   const rows=await c.query("SELECT id,direction,status FROM km_cfd_orders WHERE (symbol=$1 OR ($1='NQ' AND symbol LIKE 'NQ%')) AND duration_minutes=$2 AND expires_at=$3 ORDER BY id FOR UPDATE",[symbol,duration,new Date(expiresAt)]);
   const active=rows.rows.filter(x=>x.status==="ACTIVE"),up=active.filter(x=>x.direction==="UP").length,down=active.filter(x=>x.direction==="DOWN").length;
   if(dryRun){await c.query("ROLLBACK");return NextResponse.json({ok:true,dryRun:true,count:rows.rows.length,active:active.length,up,down,previous:existing?.outcome||"AUTO",next:direction,round:session.round,endsAt:expiresAt},{headers:{"Cache-Control":"no-store"}})}
   if(direction==="AUTO")await c.query("DELETE FROM km_cfd_round_overrides WHERE symbol=$1 AND duration_minutes=$2 AND expires_at=$3",[symbol,duration,new Date(expiresAt)]);
   else await c.query(`INSERT INTO km_cfd_round_overrides(symbol,duration_minutes,expires_at,outcome,reason,admin_id)
    VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(symbol,duration_minutes,expires_at)
    DO UPDATE SET outcome=EXCLUDED.outcome,reason=EXCLUDED.reason,admin_id=EXCLUDED.admin_id,updated_at=NOW()`,
    [symbol,duration,new Date(expiresAt),direction,reason,user.id]);
   await c.query("INSERT INTO km_cfd_round_override_audit(id,symbol,duration_minutes,expires_at,admin_id,previous_value,new_value,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
    [randomUUID(),symbol,duration,new Date(expiresAt),user.id,existing?.outcome||"AUTO",direction,reason]);
   // Clear legacy per-order reservations in this same active round so the round rule is authoritative.
   for(const order of active)await c.query("DELETE FROM km_cfd_active_overrides WHERE order_id=$1",[order.id]);
   await c.query("COMMIT");
   return NextResponse.json({ok:true,count:rows.rows.length,active:active.length,up,down,direction,roundId:session.roundId,applied:"ROUND_RULE_SAVED"},{headers:{"Cache-Control":"no-store"}});
  }catch(e){await c.query("ROLLBACK").catch(()=>{});throw e}finally{c.release()}
 }catch(e){console.error("CFD_ROUND_OVERRIDE_FAILED",e instanceof Error?e.message:"UNKNOWN");return fail("ROUND_OVERRIDE_FAILED",503)}
}

