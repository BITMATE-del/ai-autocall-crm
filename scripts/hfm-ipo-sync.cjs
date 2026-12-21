'use strict';
const {Client}=require('pg'),{createHash}=require('node:crypto');
const SOURCE='https://ustock.enterprise.it.kr/api/ipo/keyless?limit=3000';
const SAFE_CODE=/^[A-Z0-9_-]{3,32}$/;
const clean=(x,max=150)=>String(x??'').normalize('NFKC').trim().slice(0,max);
const kstDate=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const date=x=>{const v=clean(x,10);return /^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))?v:null};
const money=x=>{const n=Number(String(x??'').replaceAll(',',''));return Number.isFinite(n)&&n>=0&&n<1e12?Math.round(n*100)/100:0};
async function refresh(){
 if(!process.env.DATABASE_URL||process.env.RAILWAY_PROJECT_ID!=='4ae2f211-7bd6-4329-9465-534a051b1f5a')return;
 const c=new Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:5000});
 await c.connect();
 try{
  await c.query(`CREATE TABLE IF NOT EXISTS hfm_ipo_sync_status(id INTEGER PRIMARY KEY CHECK(id=1),last_attempt_at TIMESTAMPTZ,last_success_at TIMESTAMPTZ,last_error TEXT,source_updated_at TEXT,source_count INTEGER NOT NULL DEFAULT 0,imported_count INTEGER NOT NULL DEFAULT 0,source_status TEXT NOT NULL DEFAULT 'PENDING')`);
  await c.query('INSERT INTO hfm_ipo_sync_status(id) VALUES(1) ON CONFLICT DO NOTHING');
  await c.query('ALTER TABLE hfm_unlisted_securities ADD COLUMN IF NOT EXISTS catalog_listing_date DATE');
  const locked=(await c.query('SELECT pg_try_advisory_lock(9202271) locked')).rows[0].locked;
  if(!locked)return;
  try{
   const last=(await c.query('SELECT last_attempt_at FROM hfm_ipo_sync_status WHERE id=1')).rows[0]?.last_attempt_at;
   if(last&&Date.now()-new Date(last).getTime()<15*60*1000)return;
   await c.query("UPDATE hfm_ipo_sync_status SET last_attempt_at=NOW(),source_status='FETCHING' WHERE id=1");
   const r=await fetch(SOURCE,{headers:{Accept:'application/json','User-Agent':'HFM-Catalog-Sync/1.0'},signal:AbortSignal.timeout(20000)});
   if(!r.ok)throw Error('SOURCE_HTTP_'+r.status);
   const json=await r.json();const originals=Array.isArray(json.records)?json.records:Array.isArray(json.items)?json.items:[];
   if(json.total>0&&!originals.length)throw Error('SOURCE_HAS_NO_ROWS');
   const today=kstDate(),seen=new Set(),rows=[];
   for(const x of originals){
    const name=clean(x.company||x.name,80);if(!name||name.length<2)continue;
    const publicCode=clean(x.code,32).toUpperCase(),code=SAFE_CODE.test(publicCode)?publicCode:'IPO'+createHash('sha256').update(name.replace(/\s+/g,'').toUpperCase()).digest('hex').slice(0,16).toUpperCase();
    if(seen.has(code))continue;seen.add(code);
    const start=date(x.subscriptionStart||x.subscriptionDate),end=date(x.subscriptionEnd),listed=date(x.listingDate);
    const phase=clean(x.phase||x.ipoStage||x.ipoState,90);
    const isOffering=Boolean(start||end||x.offeringPrice);
    const type=isOffering?'IPO':'PRE_IPO';
    let stage='PREPARING';
    if(listed&&listed<=today)stage='LISTED';
    else if(start&&end&&start<=today&&end>=today)stage='OFFERING';
    else if(start||listed)stage='UPCOMING';
    const offering=money(x.offeringPrice),lower=money(x.priceMin)||offering,upper=money(x.priceMax)||offering;
    const underwriters=Array.isArray(x.underwriters)?x.underwriters.map(v=>clean(v,40)).filter(Boolean).join(', '):clean(x.underwriter||x.underwriters,100);
    rows.push({code,name,type,stage,offer_min:lower,offer_max:upper,starts_on:start,ends_on:end,listing_date:listed,underwriter:underwriters.slice(0,100),description:phase,source_asof:clean(json.latestDataAt||json.updatedAt||'',40),source_url:/^https:\/\//.test(String(x.sourceUrl||''))?clean(x.sourceUrl,500):null});
   }
   // Public upstream snapshot may legitimately contain no IPO rows: leave existing catalog untouched.
   if(rows.length){
    const result=await c.query(`INSERT INTO hfm_unlisted_securities(code,name,type,stage,visibility,offer_min,offer_max,starts_on,ends_on,underwriter,description,catalog_origin,catalog_category,catalog_asof,catalog_listing_date,catalog_synced_at,catalog_source_url)
    SELECT t.code,t.name,t.type,t.stage,'PUBLISHED',t.offer_min,t.offer_max,t.starts_on::date,t.ends_on::date,t.underwriter,t.description,'IPO_PUBLIC_FEED','공모주',t.source_asof,t.listing_date::date,NOW(),t.source_url
    FROM jsonb_to_recordset($1::jsonb) t(code text,name text,type text,stage text,offer_min numeric,offer_max numeric,starts_on text,ends_on text,underwriter text,description text,source_asof text,listing_date text,source_url text)
    ON CONFLICT(code) DO UPDATE SET catalog_origin=EXCLUDED.catalog_origin,type=EXCLUDED.type,stage=EXCLUDED.stage,
      offer_min=EXCLUDED.offer_min,offer_max=EXCLUDED.offer_max,starts_on=EXCLUDED.starts_on,
      ends_on=EXCLUDED.ends_on,underwriter=EXCLUDED.underwriter,
      catalog_listing_date=EXCLUDED.catalog_listing_date,catalog_asof=EXCLUDED.catalog_asof,
      catalog_synced_at=NOW(),catalog_source_url=EXCLUDED.catalog_source_url,updated_at=NOW()
    WHERE hfm_unlisted_securities.catalog_origin='IPO_PUBLIC_FEED' OR
          (hfm_unlisted_securities.catalog_origin='NPAY_SNAPSHOT' AND hfm_unlisted_securities.type='UNLISTED')`,[JSON.stringify(rows)]);
    console.log('HFM_IPO_IMPORT_ROWS',rows.length,result.rowCount);
   }
   await c.query("UPDATE hfm_ipo_sync_status SET last_success_at=NOW(),last_error=NULL,source_updated_at=$1,source_count=$2,imported_count=$3,source_status=$4 WHERE id=1",[clean(json.updatedAt||json.latestDataAt||'',40),Number(json.total)||rows.length,rows.length,rows.length?'OK':'EMPTY']);
   console.log('HFM_IPO_SOURCE_STATUS',json.status||'unknown','rows',rows.length);
  }catch(e){
   const err=String(e instanceof Error?e.message:e).slice(0,240);
   await c.query("UPDATE hfm_ipo_sync_status SET last_error=$1,source_status='ERROR' WHERE id=1",[err]).catch(()=>{});
   console.error('HFM_IPO_SYNC_FAILED',err);
  }finally{await c.query('SELECT pg_advisory_unlock(9202271)').catch(()=>{});}
 }finally{await c.end().catch(()=>{});}
}
function start(){setTimeout(()=>refresh().catch(e=>console.error('HFM_IPO_REFRESH',e.message)),2500).unref();setInterval(()=>refresh().catch(e=>console.error('HFM_IPO_REFRESH',e.message)),30*60*1000).unref();}
module.exports={start,refresh};
