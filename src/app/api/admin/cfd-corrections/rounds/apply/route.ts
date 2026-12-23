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
 const origin=req.headers.get("origin");
 const host=(req.headers.get("x-forwarded-host")||req.headers.get("host")||req.nextUrl.host).split(",")[0].trim().toLowerCase();
 try{if(!origin||new URL(origin).host.toLowerCase()!==host)return fail("INVALID_ORIGIN",403)}catch{return fail("INVALID_ORIGIN",403)}
 const body=await req.json().catch(()=>null);
 const date=String(body?.date||""),symbol=String(body?.symbol||"").toUpperCase(),duration=Number(body?.duration),round=Number(body?.round),direction=String(body?.direction||""),reason=String(body?.reason||"").trim(),dryRun=body?.dryRun===true;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^([A-Z0-9]{2,20})$/.test(symbol)||![3,5].includes(duration)||!Number.isInteger(round)||round<1||round>1440/duration||!["AUTO","UP","DOWN"].includes(direction)||reason.length<10||reason.length>2000)return fail("INVALID_INPUT");
 const day=Date.parse(date+"T00:00:00.000Z");
 if(!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==date)return fail("INVALID_DATE");
 const expiresAt=day-9*3600000+round*duration*60000;
 const session=getCfdRound(expiresAt-1,duration as RoundDuration);
 if(session.day!==date||session.round!==round)return fail("INVALID_ROUND");
 try{
  await ensureCFDActiveOverrides();
  const c=await database().connect();
  try{
   await c.query("BEGIN");
   const rows=await c.query("SELECT id,direction,amount_krw FROM km_cfd_orders WHERE symbol=$1 AND duration_minutes=$2 AND expires_at=$3 AND status='ACTIVE' ORDER BY id FOR UPDATE",[symbol,duration,new Date(expiresAt)]);
   if(!rows.rowCount){await c.query("ROLLBACK");return fail("NO_ACTIVE_ORDERS",409)}
   if(rows.rowCount>1000){await c.query("ROLLBACK");return fail("ROUND_TOO_LARGE",409)}
   const up=rows.rows.filter(x=>x.direction==="UP").length,down=rows.rows.filter(x=>x.direction==="DOWN").length;
   if(dryRun){await c.query("ROLLBACK");return NextResponse.json({ok:true,dryRun:true,count:rows.rowCount,up,down,round:session.round,endsAt:expiresAt,preview:"NO_WALLET_MUTATION"},{headers:{"Cache-Control":"no-store"}})}
   for(const order of rows.rows){
    const desired=direction==="AUTO"?"AUTO":order.direction===direction?"WIN":"LOSS";
    const old=(await c.query("SELECT override_value FROM km_cfd_active_overrides WHERE order_id=$1",[order.id])).rows[0]?.override_value||"AUTO";
    if(desired==="AUTO")await c.query("DELETE FROM km_cfd_active_overrides WHERE order_id=$1",[order.id]);
    else await c.query("INSERT INTO km_cfd_active_overrides(order_id,override_value,reason,admin_id) VALUES($1,$2,$3,$4) ON CONFLICT(order_id) DO UPDATE SET override_value=EXCLUDED.override_value,reason=EXCLUDED.reason,admin_id=EXCLUDED.admin_id,updated_at=NOW()",[order.id,desired,reason,user.id]);
    await c.query("INSERT INTO km_cfd_override_audit(id,order_id,admin_id,previous_value,new_value,reason) VALUES($1,$2,$3,$4,$5,$6)",[randomUUID(),order.id,user.id,old,desired,"ROUND "+session.roundId+" "+symbol+" | "+reason]);
   }
   await c.query("COMMIT");
   return NextResponse.json({ok:true,count:rows.rowCount,up,down,direction,roundId:session.roundId,applied:"PENDING_SETTLEMENT_ONLY"},{headers:{"Cache-Control":"no-store"}});
  }catch(e){await c.query("ROLLBACK").catch(()=>{});throw e}finally{c.release()}
 }catch(e){console.error("CFD_ROUND_OVERRIDE_FAILED",e instanceof Error?e.message:"UNKNOWN");return fail("ROUND_OVERRIDE_FAILED",503)}
}
