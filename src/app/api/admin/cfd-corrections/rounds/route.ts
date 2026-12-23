import {NextRequest,NextResponse} from "next/server";
import {database,currentUser,isAdmin} from "@/lib/auth";
import {ensureCFDActiveOverrides} from "@/lib/cfd-active-overrides";
import {ensureCFDCorrectionSchema} from "@/lib/cfd-correction-schema";
import {getCfdRound,type RoundDuration} from "@/lib/cfd-round";
export const dynamic="force-dynamic";
const denied=()=>NextResponse.json({error:"FORBIDDEN"},{status:403});
function dayStartKst(date:string):number{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return NaN;
 const ms=Date.parse(date+"T00:00:00.000Z");
 if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==date)return NaN;
 return ms-9*3600000;
}
export async function GET(req:NextRequest){
 const user=await currentUser();if(!user?.id||!(await isAdmin(user.id)))return denied();
 const p=req.nextUrl.searchParams, date=p.get("date")||"",duration=Number(p.get("duration")||3),
  symbol=(p.get("symbol")||"ALL").toUpperCase(),round=p.has("round")?Number(p.get("round")):null;
 const start=dayStartKst(date);
 if(!Number.isFinite(start)||![3,5].includes(duration)||!(/^(ALL|[A-Z0-9]{2,20})$/.test(symbol))||round!==null&&(!Number.isInteger(round)||round<1||round>1440/duration))
  return NextResponse.json({error:"INVALID_ROUND_FILTER"},{status:400});
 const period=duration*60000;
 const begin=round===null?start:start+(round-1)*period;
 const end=round===null?start+86400000+period:begin+period;
 try{
  await ensureCFDActiveOverrides();await ensureCFDCorrectionSchema();
  if(round===null){
   const q=await database().query(`SELECT CASE WHEN symbol ~ '^NQ[FGHJKMNQUVXZ][0-9]{1,2}$' THEN 'NQ' ELSE symbol END AS product, expires_at,
       COUNT(*)::integer AS orders,COUNT(*) FILTER(WHERE status='ACTIVE')::integer AS active,
       COUNT(*) FILTER(WHERE status='SETTLED')::integer AS settled,
       SUM(amount_krw)::text AS amount_krw
       FROM km_cfd_orders WHERE duration_minutes=$1 AND expires_at>$2 AND expires_at<=$3
       GROUP BY product,expires_at ORDER BY expires_at DESC,product LIMIT 2500`,
     [duration,new Date(start),new Date(start+86400000+period)]);
   const counts=new Map<string,{orders:number;active:number;settled:number;amountKrw:string}>();
   for(const o of q.rows){const when=new Date(o.expires_at).getTime(),r=getCfdRound(when-1,duration as RoundDuration);
    if(r.day===date&&r.endsAt===when)counts.set(o.product+":"+r.round,{orders:o.orders,active:o.active,settled:o.settled,amountKrw:o.amount_krw});
   }
   await database().query(`CREATE TABLE IF NOT EXISTS km_cfd_round_incident_reviews(
    symbol TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL,duration_minutes INTEGER NOT NULL,
    reason TEXT NOT NULL, created_by UUID NOT NULL REFERENCES km_users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY(symbol,expires_at,duration_minutes))`);
   const stored=await database().query("SELECT symbol,expires_at,reason FROM km_cfd_round_incident_reviews WHERE duration_minutes=$1 AND expires_at>$2 AND expires_at<=$3",[duration,new Date(start),new Date(start+86400000+period)]);
   const overrides=await database().query("SELECT symbol,expires_at,outcome,reason FROM km_cfd_round_overrides WHERE duration_minutes=$1 AND expires_at>$2 AND expires_at<=$3",[duration,new Date(start),new Date(start+86400000+period)]);
   const reviews=new Map<string,string>();
   for(const x of stored.rows){const when=new Date(x.expires_at).getTime(),r=getCfdRound(when-1,duration as RoundDuration);
    if(r.day===date)reviews.set(x.symbol+":"+r.round,x.reason);
   }
   const roundRules=new Map<string,{outcome:string;reason:string}>();
   for(const x of overrides.rows){const when=new Date(x.expires_at).getTime(),r=getCfdRound(when-1,duration as RoundDuration);if(r.day===date)roundRules.set(x.symbol+":"+r.round,{outcome:x.outcome,reason:x.reason})}
   const products=symbol==="ALL"?[...new Set([...q.rows.map(x=>x.product),...stored.rows.map(x=>x.symbol),...overrides.rows.map(x=>x.symbol)])].sort():[symbol];
   const rounds=products.flatMap(product=>Array.from({length:1440/duration},(_,i)=>{
    const startsAt=start+i*period,endsAt=startsAt+period,ref=getCfdRound(endsAt-1,duration as RoundDuration);
    const cnt=counts.get(product+":"+ref.round),incidentReason=reviews.get(product+":"+ref.round)||null;
    const rule=roundRules.get(product+":"+ref.round)||null;
    return {symbol:product,round:ref.round,roundId:ref.roundId,startsAt,endsAt,orders:cnt?.orders||0,active:cnt?.active||0,settled:cnt?.settled||0,amountKrw:cnt?.amountKrw||"0",incidentReason,overrideOutcome:rule?.outcome||"AUTO",overrideReason:rule?.reason||null};
   }));
   return NextResponse.json({rounds},{headers:{"Cache-Control":"private, no-store"}});
  }
  const endMs=start+round*period;
  const q=await database().query(`SELECT o.id,o.user_id,u.username,u.email,o.symbol,o.direction,o.duration_minutes,
    o.amount_krw,o.entry_price,o.exit_price,o.result,o.payout_krw,o.status,o.created_at,o.expires_at,
    (SELECT override_value FROM km_cfd_active_overrides v WHERE v.order_id=o.id) AS active_override,
    (SELECT json_build_object('id',c.id,'status',c.status,'requested_result',c.requested_result)
     FROM km_cfd_correction_requests c WHERE c.order_id=o.id ORDER BY c.created_at DESC LIMIT 1) AS correction
    FROM km_cfd_orders o JOIN km_users u ON u.id=o.user_id
    WHERE o.duration_minutes=$1 AND o.expires_at=$2 AND ($3='ALL' OR o.symbol=$3 OR ($3='NQ' AND o.symbol LIKE 'NQ%'))
    ORDER BY o.created_at DESC LIMIT 1000`,
    [duration,new Date(endMs),symbol]);
  const rule=(await database().query("SELECT outcome,reason FROM km_cfd_round_overrides WHERE symbol=$1 AND duration_minutes=$2 AND expires_at=$3",[symbol,duration,new Date(endMs)])).rows[0]||null;
  return NextResponse.json({orders:q.rows,round:getCfdRound(endMs-1,duration as RoundDuration),roundOverride:rule?{outcome:rule.outcome,reason:rule.reason}:{outcome:"AUTO",reason:""}},{headers:{"Cache-Control":"private, no-store"}});
 }catch(e){console.error("CFD_ROUND_CORRECTION_LOOKUP_FAILED",e instanceof Error?e.message:"UNKNOWN");return NextResponse.json({error:"ROUND_LOOKUP_UNAVAILABLE"},{status:503})}
}
