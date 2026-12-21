import {NextResponse} from "next/server";
import {database,currentUser} from "@/lib/auth";
import {ensureUnlisted,integer} from "@/lib/unlisted-management";
export const dynamic="force-dynamic";
export async function GET(){const user=await currentUser();if(!user?.id)return NextResponse.json({error:"LOGIN_REQUIRED"},{status:401});try{await ensureUnlisted();const d=database();const [holdings,requests,events,profile]=await Promise.all([
 d.query(`SELECT p.security_id,p.qty,p.reserved,p.cost,CASE WHEN p.qty>0 THEN ROUND(p.cost/p.qty,2) ELSE 0 END AS average_price,s.name,s.code,s.type,s.stage,s.offer_min,s.offer_max,s.reference_buy,s.reference_sell,s.logo_data,s.starts_on,s.ends_on FROM hfm_unlisted_positions p JOIN hfm_unlisted_securities s ON s.id=p.security_id WHERE p.member_id=$1 AND (p.qty>0 OR p.reserved>0) ORDER BY s.name`,[user.id]),
 d.query("SELECT id,security_id,qty,status,requested_at,reviewed_at FROM hfm_unlisted_transfers WHERE member_id=$1 ORDER BY requested_at DESC LIMIT 60",[user.id]),
 d.query("SELECT e.id,e.security_id,e.action,e.qty,e.unit_price,e.created_at,s.name,s.code FROM hfm_unlisted_events e JOIN hfm_unlisted_securities s ON s.id=e.security_id WHERE e.member_id=$1 ORDER BY e.created_at DESC LIMIT 80",[user.id]),
 d.query("SELECT u.username,COALESCE(p.legal_name,'') AS name FROM km_users u LEFT JOIN km_member_profiles p ON p.user_id=u.id WHERE u.id=$1",[user.id])]);
 return NextResponse.json({holdings:holdings.rows,requests:requests.rows,events:events.rows,account:profile.rows[0]||{username:user.username,name:""}},{headers:{"Cache-Control":"no-store, private"}})}catch{return NextResponse.json({error:"UNLISTED_UNAVAILABLE"},{status:503})}}
export async function POST(req:Request){const user=await currentUser();if(!user?.id)return NextResponse.json({error:"LOGIN_REQUIRED"},{status:401});
 const origin=req.headers.get("origin"),host=(req.headers.get("x-forwarded-host")||req.headers.get("host")||new URL(req.url).host).split(",")[0].trim();try{if(!origin||new URL(origin).host!==host)return NextResponse.json({error:"INVALID_ORIGIN"},{status:403})}catch{return NextResponse.json({error:"INVALID_ORIGIN"},{status:403})}
 let b:{securityId?:string;qty?:number};try{b=await req.json()}catch{return NextResponse.json({error:"INVALID_REQUEST"},{status:400})}
 let qty:number;try{qty=integer(b.qty);if(!qty)throw Error()}catch{return NextResponse.json({error:"INVALID_QUANTITY"},{status:400})}
 try{await ensureUnlisted();const c=await database().connect();try{await c.query("BEGIN");
 const p=(await c.query("SELECT p.qty,s.stage,s.name FROM hfm_unlisted_positions p JOIN hfm_unlisted_securities s ON s.id=p.security_id WHERE p.member_id=$1 AND p.security_id=$2 FOR UPDATE OF p",[user.id,b.securityId])).rows[0];
 if(!p||p.stage!=="LISTED")throw Error("NOT_LISTED");
 const local=new Date(Date.now()+9*3600000),hours=local.getUTCHours();if(hours<8)throw Error("AFTER_8AM_ONLY");
 const requested=(await c.query("SELECT COALESCE(SUM(qty),0) AS qty FROM hfm_unlisted_transfers WHERE member_id=$1 AND security_id=$2 AND status='PENDING'",[user.id,b.securityId])).rows[0];
 if(Number(p.qty)-Number(requested.qty)<qty)throw Error("INSUFFICIENT_AVAILABLE_SHARES");
 const profile=(await c.query("SELECT bank,account_ciphertext FROM km_member_profiles WHERE user_id=$1",[user.id])).rows[0];
 const broker=String(profile?.bank||"").slice(0,100),mask="등록 계좌";
 await c.query("INSERT INTO hfm_unlisted_transfers(member_id,security_id,qty,broker,account_masked) VALUES($1,$2,$3,$4,$5)",[user.id,b.securityId,qty,broker,mask]);
 await c.query("COMMIT");return NextResponse.json({ok:true,status:"PENDING"},{status:201})
 }catch(e){await c.query("ROLLBACK");throw e}finally{c.release()}}catch(e){const code=e instanceof Error?e.message:"UNAVAILABLE";return NextResponse.json({error:code},{status:code==="UNAVAILABLE"?503:409})}}
