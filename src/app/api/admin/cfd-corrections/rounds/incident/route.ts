import {NextRequest,NextResponse} from "next/server";
import {currentUser,database,isAdmin} from "@/lib/auth";
import {getCfdRound,type RoundDuration} from "@/lib/cfd-round";
export const dynamic="force-dynamic";
const bad=(error:string,status=400)=>NextResponse.json({error},{status,headers:{"Cache-Control":"no-store"}});
export async function POST(req:NextRequest){
 const u=await currentUser();if(!u?.id||!await isAdmin(u.id))return bad("FORBIDDEN",403);
 const role=await database().query("SELECT role FROM km_admin_roles WHERE user_id=$1",[u.id]);
 if(role.rows[0]?.role!=="SUPER_ADMIN")return bad("SUPER_ADMIN_REQUIRED",403);
 const origin=req.headers.get("origin");const host=(req.headers.get("x-forwarded-host")||req.headers.get("host")||req.nextUrl.host).split(",")[0].trim().toLowerCase();
 try{if(!origin||new URL(origin).host.toLowerCase()!==host)return bad("INVALID_ORIGIN",403)}catch{return bad("INVALID_ORIGIN",403)}
 const b=await req.json().catch(()=>null),date=String(b?.date||""),symbol=String(b?.symbol||"").toUpperCase(),
 duration=Number(b?.duration),round=Number(b?.round),reason=String(b?.reason||"").trim();
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^([A-Z0-9]{2,20})$/.test(symbol)||![3,5].includes(duration)||!Number.isInteger(round)||round<1||round>1440/duration||reason.length<10||reason.length>2000)return bad("INVALID_INPUT");
 const day=Date.parse(date+"T00:00:00.000Z");
 if(!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==date)return bad("INVALID_DATE");
 const expiry=day-9*3600000+round*duration*60000;
 const session=getCfdRound(expiry-1,duration as RoundDuration);
 if(session.day!==date||session.round!==round)return bad("INVALID_ROUND");
 try{
  await database().query(`CREATE TABLE IF NOT EXISTS km_cfd_round_incident_reviews(symbol TEXT NOT NULL,expires_at TIMESTAMPTZ NOT NULL,duration_minutes INTEGER NOT NULL,reason TEXT NOT NULL,created_by UUID NOT NULL REFERENCES km_users(id),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(symbol,expires_at,duration_minutes))`);
  await database().query(`INSERT INTO km_cfd_round_incident_reviews(symbol,expires_at,duration_minutes,reason,created_by) VALUES($1,$2,$3,$4,$5)
   ON CONFLICT(symbol,expires_at,duration_minutes) DO UPDATE SET reason=EXCLUDED.reason,created_by=EXCLUDED.created_by,updated_at=NOW()`,[symbol,new Date(expiry),duration,reason,u.id]);
  return NextResponse.json({ok:true,round:session.round,incidentRecorded:true,financialEffect:false},{headers:{"Cache-Control":"no-store"}});
 }catch(e){console.error("CFD_ROUND_INCIDENT_RECORD_FAILED",e instanceof Error?e.message:"UNKNOWN");return bad("INCIDENT_RECORD_FAILED",503)}
}