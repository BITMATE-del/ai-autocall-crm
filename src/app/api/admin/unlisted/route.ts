import {NextResponse} from "next/server";
import {randomUUID} from "node:crypto";
import {database,currentAdminSession,currentUser,isAdmin} from "@/lib/auth";
import {ensureUnlisted,allowedTypes,allowedStages,integer,money} from "@/lib/unlisted-management";
export const dynamic="force-dynamic";
const error=(e:string,status=400)=>NextResponse.json({error:e},{status});
async function admin(){const u=await currentAdminSession()||await currentUser();if(!u?.id||!await isAdmin(u.id))return null;return u;}
function sameOrigin(req:Request){try{const origin=req.headers.get("origin"),host=(req.headers.get("x-forwarded-host")||req.headers.get("host")||new URL(req.url).host).split(",")[0].trim();return !!origin&&new URL(origin).host===host}catch{return false}}
function string(v:unknown,max=100){return String(v??"").trim().slice(0,max)}
export async function GET(req:Request){const actor=await admin();if(!actor)return error('FORBIDDEN',403);try{
 await ensureUnlisted();const d=database(),q=string(new URL(req.url).searchParams.get('q'),80),member=string(new URL(req.url).searchParams.get('member'),80);
 const [securities,members,positions,events,transfers]=await Promise.all([
 d.query("SELECT id,code,name,type,stage,visibility,offer_min,offer_max,reference_buy,reference_sell,starts_on,ends_on,underwriter,description,logo_data,catalog_origin,catalog_category,catalog_asof FROM hfm_unlisted_securities ORDER BY name LIMIT 2500"),
 d.query("SELECT u.id,u.username,COALESCE(mp.legal_name,'') AS legal_name FROM km_users u LEFT JOIN km_member_profiles mp ON mp.user_id=u.id WHERE ($1='' OR u.username ILIKE '%'||$1||'%' OR mp.legal_name ILIKE '%'||$1||'%') AND NOT EXISTS(SELECT 1 FROM km_admin_roles a WHERE a.user_id=u.id) ORDER BY u.username LIMIT 100",[q]),
 d.query("SELECT p.member_id,p.security_id,p.qty,p.reserved,p.cost,s.code,s.name,u.username,CASE WHEN p.qty>0 THEN ROUND(p.cost/p.qty,2) ELSE 0 END AS average_price FROM hfm_unlisted_positions p JOIN hfm_unlisted_securities s ON s.id=p.security_id JOIN km_users u ON u.id=p.member_id WHERE ($1='' OR u.username ILIKE '%'||$1||'%' OR p.member_id::text=$1) ORDER BY p.updated_at DESC LIMIT 200",[member]),
 d.query("SELECT e.id,e.action,e.qty,e.unit_price,e.before_state,e.after_state,e.created_at,s.code,u.username FROM hfm_unlisted_events e JOIN hfm_unlisted_securities s ON s.id=e.security_id JOIN km_users u ON u.id=e.member_id ORDER BY e.created_at DESC LIMIT 80"),
 d.query("SELECT t.*,s.code,s.name,u.username FROM hfm_unlisted_transfers t JOIN hfm_unlisted_securities s ON s.id=t.security_id JOIN km_users u ON u.id=t.member_id ORDER BY t.requested_at DESC LIMIT 80")]);
 return NextResponse.json({securities:securities.rows,members:members.rows,positions:positions.rows,events:events.rows,transfers:transfers.rows},{headers:{"Cache-Control":"no-store"}});
 }catch(e){console.error("UNLISTED_LIST_FAILED",e);return error("UNLISTED_UNAVAILABLE",503)}}
export async function POST(req:Request){const actor=await admin();if(!actor)return error('FORBIDDEN',403);if(!sameOrigin(req))return error('INVALID_ORIGIN',403);
 let b:Record<string,unknown>;try{b=await req.json()}catch{return error('INVALID_JSON')}
 const action=string(b.action,32);
 try{await ensureUnlisted();const d=database();
 if(action==='SAVE_SECURITY'){
  const code=string(b.code,32).toUpperCase(),name=string(b.name,80),type=string(b.type,30),stage=string(b.stage,30),visibility=string(b.visibility,20);
  if(!/^[A-Z0-9_-]{3,32}$/.test(code)||name.length<2||!allowedTypes.includes(type)||!allowedStages.includes(stage)||!['DRAFT','PUBLISHED','CLOSED'].includes(visibility))return error('INVALID_SECURITY');
  const offerMin=money(b.offerMin),offerMax=money(b.offerMax),referenceBuy=money(b.referenceBuy),referenceSell=money(b.referenceSell);
  if(Number(offerMax)>0&&Number(offerMax)<Number(offerMin))return error('INVALID_OFFER_RANGE');
  const starts=string(b.starts,10)||null,ends=string(b.ends,10)||null;
  for(const date of [starts,ends])if(date&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date).toISOString().slice(0,10)!==date))return error('INVALID_DATE');
  if(starts&&ends&&starts>ends)return error('INVALID_DATES');
  const logo=string(b.logoData,1200000);if(logo&&!/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(logo))return error('INVALID_LOGO');
  const id=string(b.id,80),underwriter=string(b.underwriter,100),description=string(b.description,2000);
  const c=await d.connect();try{await c.query('BEGIN');
   let result;
   if(id){result=await c.query(`UPDATE hfm_unlisted_securities SET code=$2,name=$3,type=$4,stage=$5,visibility=$6,offer_min=$7,offer_max=$8,reference_buy=$9,reference_sell=$10,starts_on=$11,ends_on=$12,underwriter=$13,description=$14,logo_data=CASE WHEN $15='' THEN logo_data ELSE $15 END,catalog_origin='MANUAL',updated_at=NOW() WHERE id=$1 RETURNING id`,[id,code,name,type,stage,visibility,offerMin,offerMax,referenceBuy,referenceSell,starts,ends,underwriter,description,logo]);}
   else{result=await c.query(`INSERT INTO hfm_unlisted_securities(code,name,type,stage,visibility,offer_min,offer_max,reference_buy,reference_sell,starts_on,ends_on,underwriter,description,logo_data) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,[code,name,type,stage,visibility,offerMin,offerMax,referenceBuy,referenceSell,starts,ends,underwriter,description,logo||null]);}
   if(!result.rowCount)throw Error('SECURITY_NOT_FOUND');
   await c.query("INSERT INTO hfm_unlisted_audit(actor_id,action,security_id,detail) VALUES($1,$2,$3,$4::jsonb)",[actor.id,id?'SECURITY_EDIT':'SECURITY_CREATE',result.rows[0].id,JSON.stringify({code,name,type,stage,visibility,offerMin,offerMax,referenceBuy,referenceSell})]);await c.query('COMMIT');
   return NextResponse.json({ok:true,id:result.rows[0].id});
  }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
 if(action==='TRANSFER_REVIEW'){
  const id=string(b.id,80),decision=string(b.decision,20);if(!['APPROVED','REJECTED'].includes(decision))return error('INVALID_DECISION');
  const confirmed=b.externalConfirmed===true;
  if(decision==='APPROVED'&&!confirmed)return error('EXTERNAL_TRANSFER_NOT_CONFIRMED');
  const c=await d.connect();try{await c.query('BEGIN');const t=(await c.query("SELECT * FROM hfm_unlisted_transfers WHERE id=$1 FOR UPDATE",[id])).rows[0];if(!t||t.status!=='PENDING')throw Error('TRANSFER_NOT_PENDING');
   if(decision==='APPROVED'){
    const p=(await c.query("SELECT * FROM hfm_unlisted_positions WHERE member_id=$1 AND security_id=$2 FOR UPDATE",[t.member_id,t.security_id])).rows[0];
    const q=Number(t.qty);if(!p||Number(p.qty)<q)throw Error('INSUFFICIENT_HOLDING');
    const remaining=Number(p.qty)-q;const nextCost=remaining===0?'0':(Number(p.cost)*(remaining/Number(p.qty))).toFixed(2);
    await c.query("UPDATE hfm_unlisted_positions SET qty=$3,cost=$4,updated_at=NOW() WHERE member_id=$1 AND security_id=$2",[t.member_id,t.security_id,remaining,nextCost]);
    await c.query("INSERT INTO hfm_unlisted_events(member_id,security_id,action,qty,unit_price,before_state,after_state,actor_id) VALUES($1,$2,'TRANSFER_OUT',$3,0,$4::jsonb,$5::jsonb,$6)",[t.member_id,t.security_id,q,JSON.stringify({qty:p.qty,reserved:p.reserved,cost:p.cost}),JSON.stringify({qty:remaining,reserved:p.reserved,cost:nextCost}),actor.id]);
   }
   await c.query("UPDATE hfm_unlisted_transfers SET status=$2,reviewed_at=NOW(),reviewed_by=$3,external_confirmed=$4 WHERE id=$1",[id,decision,actor.id,confirmed]);
   await c.query("INSERT INTO hfm_unlisted_audit(actor_id,action,member_id,security_id,detail) VALUES($1,'TRANSFER_REVIEW',$2,$3,$4::jsonb)",[actor.id,t.member_id,t.security_id,JSON.stringify({id,decision,confirmed,qty:t.qty})]);
   await c.query('COMMIT');return NextResponse.json({ok:true});
  }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}}
 if(!['GRANT','BUY','RESERVE','CONFIRM','CANCEL','RECALL','SELL','AVG'].includes(action))return error('INVALID_ACTION');
 const memberId=string(b.memberId,80),securityId=string(b.securityId,80),qty=action==='AVG'?0:integer(b.qty),unitPrice=['GRANT','BUY','CONFIRM','SELL','AVG'].includes(action)?money(b.price):'0';
 if(action!=='AVG'&&qty<=0)return error('INVALID_QUANTITY');
 const c=await d.connect();try{await c.query('BEGIN');
 const member=await c.query("SELECT id FROM km_users WHERE id=$1 AND NOT EXISTS(SELECT 1 FROM km_admin_roles a WHERE a.user_id=km_users.id)",[memberId]);
 const sec=await c.query("SELECT id FROM hfm_unlisted_securities WHERE id=$1",[securityId]);
 if(!member.rowCount||!sec.rowCount)throw Error('INVALID_MEMBER_OR_SECURITY');
 await c.query("INSERT INTO hfm_unlisted_positions(member_id,security_id) VALUES($1,$2) ON CONFLICT DO NOTHING",[memberId,securityId]);
 const prev=(await c.query("SELECT qty,reserved,cost FROM hfm_unlisted_positions WHERE member_id=$1 AND security_id=$2 FOR UPDATE",[memberId,securityId])).rows[0];
 let q=Number(prev.qty),res=Number(prev.reserved),cost=Number(prev.cost),price=Number(unitPrice);
 if(['GRANT','BUY'].includes(action)){q+=qty;cost+=qty*price}
 else if(action==='RESERVE')res+=qty;
 else if(action==='CONFIRM'){if(res<qty)throw Error('RESERVATION_INSUFFICIENT');res-=qty;q+=qty;cost+=qty*price}
 else if(action==='CANCEL'){if(res<qty)throw Error('RESERVATION_INSUFFICIENT');res-=qty}
 else if(action==='RECALL'||action==='SELL'){if(q<qty)throw Error('HOLDING_INSUFFICIENT');cost=q===qty?0:cost*(q-qty)/q;q-=qty}
 else if(action==='AVG'){if(q===0)throw Error('NO_HOLDING');cost=q*price}
 if(!Number.isSafeInteger(q)||!Number.isSafeInteger(res)||q>1000000000||res>1000000000||!Number.isFinite(cost)||cost<0||cost>1e16)throw Error('POSITION_OVERFLOW');
 const nextCost=cost.toFixed(2),before={qty:prev.qty,reserved:prev.reserved,cost:prev.cost},after={qty:q,reserved:res,cost:nextCost};
 await c.query("UPDATE hfm_unlisted_positions SET qty=$3,reserved=$4,cost=$5,updated_at=NOW() WHERE member_id=$1 AND security_id=$2",[memberId,securityId,q,res,nextCost]);
 await c.query("INSERT INTO hfm_unlisted_events(member_id,security_id,action,qty,unit_price,before_state,after_state,actor_id) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8)",[memberId,securityId,action,qty,unitPrice,JSON.stringify(before),JSON.stringify(after),actor.id]);
 await c.query("INSERT INTO hfm_unlisted_audit(actor_id,action,security_id,member_id,detail) VALUES($1,$2,$3,$4,$5::jsonb)",[actor.id,action,securityId,memberId,JSON.stringify({qty,unitPrice,before,after})]);
 await c.query('COMMIT');return NextResponse.json({ok:true,before,after});
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 }catch(e){const code=e instanceof Error?e.message:'UNAVAILABLE';console.error("UNLISTED_CHANGE_FAILED",code);return error(/^(INVALID_|NO_HOLDING|RESERVATION_INSUFFICIENT|HOLDING_INSUFFICIENT|POSITION_OVERFLOW|SECURITY_NOT_FOUND|TRANSFER_NOT_PENDING|INSUFFICIENT_HOLDING)/.test(code)?code:'UNLISTED_CHANGE_FAILED',/INVALID_|INSUFFICIENT|NOT_PENDING|NO_HOLDING/.test(code)?409:503)}}
