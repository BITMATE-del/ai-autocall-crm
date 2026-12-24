const {Client}=require('pg'),{randomBytes,createHmac}=require('node:crypto');
(async()=>{
 const url=process.env.DATABASE_URL;
 if(!url || new URL(url).hostname!=='postgres.railway.internal' || process.env.RAILWAY_PROJECT_ID!=='ab3ff2cc-ade5-442f-a22e-4e10216e4eff') throw Error('Expected dedicated HFM database');
 const c=new Client({connectionString:url});await c.connect();
 await c.query('BEGIN');
 await c.query('SELECT pg_advisory_xact_lock(920113)');
 await c.query('CREATE TABLE IF NOT EXISTS hfm_preview_access (id int PRIMARY KEY, preview_password text NOT NULL, admin_initial_password text NOT NULL)');
 const secret=()=>randomBytes(24).toString('hex');
 await c.query('INSERT INTO hfm_preview_access VALUES (1,$1,$2) ON CONFLICT DO NOTHING',[secret(),secret()]);
 const {rows:[access]}=await c.query('SELECT * FROM hfm_preview_access WHERE id=1');
 // All required core tables are prepared before listening; no existing customer data is imported.
 for(const statement of ["CREATE TABLE IF NOT EXISTS km_users(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),email TEXT NOT NULL UNIQUE,username TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())","CREATE TABLE IF NOT EXISTS km_admin_roles(user_id UUID PRIMARY KEY REFERENCES km_users(id),role TEXT NOT NULL DEFAULT 'SUPER_ADMIN',created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())","CREATE TABLE IF NOT EXISTS km_organizations(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),type TEXT NOT NULL CHECK(type IN ('HQ','SUB_HQ','AGENT')),name TEXT NOT NULL,parent_id UUID REFERENCES km_organizations(id),status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','SUSPENDED')),created_by UUID REFERENCES km_users(id),created_at TIMESTAMPTZ DEFAULT NOW(),CHECK ((type='HQ' AND parent_id IS NULL) OR (type<>'HQ' AND parent_id IS NOT NULL)))","CREATE UNIQUE INDEX IF NOT EXISTS km_org_one_hq ON km_organizations(type) WHERE type='HQ'","INSERT INTO km_organizations(id,type,name) VALUES('00000000-0000-4000-8000-000000000001','HQ','HFM KOREA 본사') ON CONFLICT DO NOTHING","CREATE TABLE IF NOT EXISTS km_krw_wallets(user_id UUID PRIMARY KEY REFERENCES km_users(id),balance BIGINT NOT NULL DEFAULT 0 CHECK(balance>=0),updated_at TIMESTAMPTZ DEFAULT NOW())","CREATE TABLE IF NOT EXISTS km_cfd_orders(id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES km_users(id),request_id UUID NOT NULL,symbol TEXT NOT NULL,direction TEXT NOT NULL,duration_minutes INTEGER NOT NULL,amount_krw BIGINT NOT NULL,entry_price NUMERIC(24,10) NOT NULL,exit_price NUMERIC(24,10),status TEXT NOT NULL DEFAULT 'ACTIVE',result TEXT,payout_krw BIGINT,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),expires_at TIMESTAMPTZ NOT NULL,settled_at TIMESTAMPTZ,UNIQUE(user_id,request_id))","CREATE TABLE IF NOT EXISTS km_krw_ledger(id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES km_users(id),order_id UUID REFERENCES km_cfd_orders(id),kind TEXT NOT NULL,delta_krw BIGINT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(order_id,kind))","CREATE TABLE IF NOT EXISTS km_funding_requests(id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES km_users(id),kind TEXT NOT NULL CHECK(kind IN ('DEPOSIT','WITHDRAW')),amount_krw BIGINT NOT NULL CHECK(amount_krw>0),status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),reviewed_at TIMESTAMPTZ,reviewed_by UUID REFERENCES km_users(id),admin_note TEXT)","CREATE INDEX IF NOT EXISTS km_funding_member_created ON km_funding_requests(user_id,created_at DESC)","CREATE TABLE IF NOT EXISTS km_support_tickets(id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES km_users(id),category TEXT NOT NULL DEFAULT 'DEPOSIT_ACCOUNT',message TEXT NOT NULL,reply TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),replied_at TIMESTAMPTZ,read_at TIMESTAMPTZ,answered_by UUID REFERENCES km_users(id))","CREATE TABLE IF NOT EXISTS km_deposit_share_policies(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),organization_id UUID NOT NULL REFERENCES km_organizations(id),sub_hq_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK(sub_hq_rate_bps BETWEEN 0 AND 10000),min_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK(min_rate_bps BETWEEN 0 AND 10000),max_rate_bps INTEGER NOT NULL DEFAULT 10000 CHECK(max_rate_bps BETWEEN 0 AND 10000),allow_agent_override BOOLEAN NOT NULL DEFAULT FALSE,effective_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),created_by UUID REFERENCES km_users(id),reason TEXT NOT NULL DEFAULT '',created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())","CREATE INDEX IF NOT EXISTS km_dsp_org_effective ON km_deposit_share_policies(organization_id,effective_at DESC)","CREATE TABLE IF NOT EXISTS km_deposit_share_records(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),source_kind TEXT NOT NULL,source_id TEXT NOT NULL,member_id UUID NOT NULL REFERENCES km_users(id),agent_id UUID NOT NULL REFERENCES km_users(id),agent_org_id UUID NOT NULL REFERENCES km_organizations(id),sub_hq_id UUID NOT NULL REFERENCES km_organizations(id),deposit_amount_krw BIGINT NOT NULL,original_asset TEXT NOT NULL,original_amount NUMERIC(30,12) NOT NULL,exchange_rate NUMERIC(30,12) NOT NULL,sub_hq_rate_bps INTEGER NOT NULL,agent_rate_bps INTEGER NOT NULL,sub_hq_base_krw BIGINT NOT NULL,agent_base_krw BIGINT NOT NULL,confirmed_at TIMESTAMPTZ NOT NULL,calculation_status TEXT NOT NULL DEFAULT 'CALCULATED' CHECK(calculation_status IN ('CALCULATED','REVERSED')),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(source_kind,source_id))","CREATE INDEX IF NOT EXISTS km_dsr_agent_time ON km_deposit_share_records(agent_org_id,confirmed_at DESC)","CREATE INDEX IF NOT EXISTS km_dsr_sub_time ON km_deposit_share_records(sub_hq_id,confirmed_at DESC)","CREATE INDEX IF NOT EXISTS km_dsr_source_member ON km_deposit_share_records(source_kind,source_id,member_id)","CREATE TABLE IF NOT EXISTS km_deposit_share_adjustments(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),record_id UUID NOT NULL REFERENCES km_deposit_share_records(id),reason TEXT NOT NULL,actor_id UUID NOT NULL REFERENCES km_users(id),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),kind TEXT NOT NULL)","CREATE UNIQUE INDEX IF NOT EXISTS km_deposit_share_one_reversal ON km_deposit_share_adjustments(record_id) WHERE kind='REVERSAL'"])await c.query(statement);
 // On this isolated HFM project, complete previously submitted pending applications as requested.

 // Ensure the independent database contains member restriction records before any login.
 await c.query("ALTER TABLE km_users ADD COLUMN IF NOT EXISTS frozen BOOLEAN NOT NULL DEFAULT FALSE");
 await c.query("CREATE TABLE IF NOT EXISTS km_member_restrictions(user_id UUID PRIMARY KEY REFERENCES km_users(id),stock_trading_blocked BOOLEAN NOT NULL DEFAULT FALSE,cfd_trading_blocked BOOLEAN NOT NULL DEFAULT FALSE,deposits_withdrawals_blocked BOOLEAN NOT NULL DEFAULT FALSE,login_blocked BOOLEAN NOT NULL DEFAULT FALSE,updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),updated_by UUID REFERENCES km_users(id))");
 await c.query("CREATE TABLE IF NOT EXISTS km_member_restriction_logs(id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES km_users(id),admin_id UUID NOT NULL REFERENCES km_users(id),previous_state JSONB NOT NULL,new_state JSONB NOT NULL,reason TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now())");
 await c.query("INSERT INTO km_member_restrictions(user_id,stock_trading_blocked,cfd_trading_blocked,deposits_withdrawals_blocked,login_blocked) SELECT id,TRUE,TRUE,TRUE,TRUE FROM km_users WHERE frozen=TRUE ON CONFLICT(user_id) DO NOTHING");
 // Catalog-only import.  No holdings, member or cash data are read from the source.
 await c.query(`CREATE TABLE IF NOT EXISTS hfm_unlisted_securities(
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),code TEXT NOT NULL UNIQUE,name TEXT NOT NULL,type TEXT NOT NULL CHECK(type IN ('UNLISTED','IPO','PRE_IPO')),
 stage TEXT NOT NULL DEFAULT 'PREPARING',visibility TEXT NOT NULL DEFAULT 'DRAFT',offer_min NUMERIC(20,2) NOT NULL DEFAULT 0,offer_max NUMERIC(20,2) NOT NULL DEFAULT 0,
 reference_buy NUMERIC(20,2) NOT NULL DEFAULT 0,reference_sell NUMERIC(20,2) NOT NULL DEFAULT 0,
 starts_on DATE,ends_on DATE,underwriter TEXT NOT NULL DEFAULT '',description TEXT NOT NULL DEFAULT '',
 logo_data TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
 for(const field of [
  "catalog_origin TEXT NOT NULL DEFAULT 'MANUAL'",
  "catalog_category TEXT NOT NULL DEFAULT ''",
  "catalog_english_name TEXT NOT NULL DEFAULT ''",
  "catalog_stock_type TEXT NOT NULL DEFAULT ''",
  "catalog_source_url TEXT",
  "catalog_asof TEXT",
  "catalog_synced_at TIMESTAMPTZ"
 ])await c.query('ALTER TABLE hfm_unlisted_securities ADD COLUMN IF NOT EXISTS '+field);
 const snapshot=require('../data/hfm-unlisted-source.json');
 if(snapshot.items.length<1000)throw Error('Catalog snapshot incomplete');
 const imported=await c.query(`INSERT INTO hfm_unlisted_securities(
  code,name,type,stage,visibility,logo_data,catalog_origin,catalog_category,catalog_english_name,
  catalog_stock_type,catalog_source_url,catalog_asof,catalog_synced_at)
 SELECT p.code,p.name,'UNLISTED','PREPARING','PUBLISHED',p.logo_url,'NPAY_SNAPSHOT',p.category,p.english_name,
        p.stock_type,p.source_url,p.asof,NOW()
 FROM jsonb_to_recordset($1::jsonb) AS p(code text,name text,category text,english_name text,stock_type text,logo_url text,source_url text,asof text)
 ON CONFLICT(code) DO UPDATE SET
  name=EXCLUDED.name,catalog_category=EXCLUDED.catalog_category,
  catalog_english_name=EXCLUDED.catalog_english_name,catalog_stock_type=EXCLUDED.catalog_stock_type,
  catalog_source_url=EXCLUDED.catalog_source_url,catalog_asof=EXCLUDED.catalog_asof,
  catalog_synced_at=NOW(),updated_at=NOW()
 WHERE hfm_unlisted_securities.catalog_origin='NPAY_SNAPSHOT'`,[
  JSON.stringify(snapshot.items.map(x=>({
   code:x.code,name:x.name,category:x.category,english_name:x.englishName||'',stock_type:x.stockType||'',
   logo_url:x.logoUrl||null,source_url:x.sourceUrl||null,asof:x.asOf||null
  })))
 ]);
 console.log('HFM02_UNLISTED_CATALOG_READY',snapshot.items.length,imported.rowCount);

 // One-time evidence-backed recovery of a historical signup address from Railway ingress.
 // Only applies to an exact user/time match when the original DB field is still empty.
 // The IP is supplied through the admin service variable, never stored in repository code or logs.
 if(process.env.KM_SERVICE_MODE==='admin'&&process.env.HFM_SIGNUP_IP_RECOVERY){
  try{
   const {isIP}=require('node:net');
   const recovery=JSON.parse(process.env.HFM_SIGNUP_IP_RECOVERY);
   const ip=String(recovery.ip||''),username=String(recovery.username||''),when=new Date(recovery.createdAt);
   if(!isIP(ip)||!/^[a-z0-9_]{4,20}$/i.test(username)||!Number.isFinite(when.getTime()))throw Error('INVALID_RECOVERY_PARAMETERS');
   const exists=await c.query("SELECT to_regclass('public.km_signup_approvals') IS NOT NULL AS table_exists,EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='km_signup_approvals' AND column_name='signup_ip') AS column_exists");
   if(exists.rows[0]?.table_exists&&exists.rows[0]?.column_exists){
    const repaired=await c.query(`UPDATE km_signup_approvals a SET signup_ip=$1
      FROM km_users u WHERE a.user_id=u.id AND lower(u.username)=lower($2)
      AND a.signup_ip IS NULL
      AND a.created_at BETWEEN $3::timestamptz-INTERVAL '2 minutes' AND $3::timestamptz+INTERVAL '2 minutes'
      RETURNING a.user_id`,[ip,username,when.toISOString()]);
    console.log('SIGNUP_IP_HISTORICAL_RECOVERY_MATCHES',repaired.rowCount);
   }else console.warn('SIGNUP_IP_HISTORICAL_RECOVERY_SCHEMA_MISSING');
  }catch(e){console.error('SIGNUP_IP_HISTORICAL_RECOVERY_SKIPPED',String(e.message||'ERROR').slice(0,80))}
 }
 console.log('HFM02_CORE_SCHEMA_READY',19);
 await c.query('COMMIT');await c.end();
 const derive=(purpose)=>createHmac('sha256',url).update('hfm02/'+purpose).digest('hex');
 process.env.SESSION_SECRET ||= derive('session');
 process.env.ACCOUNT_ENCRYPTION_KEY_V2 ||= derive('account');
 if(process.env.KM_SERVICE_MODE==='admin')process.env.KM_ADMIN_INITIAL_PASSWORD ||= access.admin_initial_password;
 setTimeout(async()=>{
  const base='http://127.0.0.1:'+process.env.PORT;
  const admin=process.env.KM_SERVICE_MODE==='admin';
  const paths=admin?['/admin','/partner/login']:['/','/auth','/assets/brand/hfm-korea-original-logo.png','/api/stocks/quote?symbol=005930','/api/crypto/markets','/api/commodities/health','/api/futures/nasdaq/candles?interval=1m','/api/futures/nasdaq/quote'];
  await Promise.all(paths.map(async path=>{
   try {
    const r=await fetch(base+path,{redirect:'manual',headers:{},signal:AbortSignal.timeout(20000)});
    let result=r.headers.get('content-type')?.split(';')[0];
    if(path.startsWith('/api/')){
     const j=await r.json();
     result=j.candles?.length?'NQ candles '+j.candles.length:j.symbol==='NQ'?(j.quoteAvailable?'NQ price ready':'NQ quote awaiting active market'):j.quote?.price>0?'stock quote '+j.quote.asOf:j.markets?'coins '+j.markets.filter(m=>m.price>0).length:j.statuses?.[0]?.quoteAvailable?'gold quote '+j.statuses[0].asOf:'unavailable';
    }else if(result==='text/html'){const html=await r.text();result='logo='+html.includes('hfm-korea-original-logo.png')}
    console.log('HFM02_CHECK',path,r.status,result)
   }catch{ console.log('HFM02_CHECK',path,'failed') }
  }));
  // Read-only internal Nasdaq feed smoke check: server logs report actual Massive entitlement/contract/candles.
  // No account mutation, no trade submission, no API keys or prices exposed in logs.
  if(!admin&&process.env.MASSIVE_API_KEY){
   const probe=async(path,params)=>{
    const endpoint=new URL('https://api.massive.com'+path);
    for(const [k,v] of Object.entries(params))endpoint.searchParams.set(k,String(v));
    endpoint.searchParams.set('apiKey',process.env.MASSIVE_API_KEY);
    const response=await fetch(endpoint,{headers:{Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(9000)});
    const payload=await response.json().catch(()=>null);
    if(!response.ok||payload?.status!=='OK'||!Array.isArray(payload?.results))throw Error('HTTP_'+response.status);
    return payload.results;
   };
   try{
    const date=new Date(Date.now()-8*3600000).toISOString().slice(0,10);
    const contracts=await probe('/futures/v1/contracts',{product_code:'NQ',date,active:'true',type:'single',limit:'100',sort:'ticker.asc'});
    const live=contracts.filter(x=>/^NQ[FGHJKMNQUVXZ][0-9]{1,2}$/.test(String(x.ticker||''))&&Number(x.days_to_maturity)>=0&&Number.isFinite(Number(x.days_to_maturity))).sort((a,b)=>Number(a.days_to_maturity)-Number(b.days_to_maturity));
    if(!live.length)throw Error('NO_ACTIVE_CONTRACT');
    const bars=await probe('/futures/v1/aggs/'+live[0].ticker,{resolution:'1min',sort:'window_start.desc',limit:'5'});
    console.log('MASSIVE_NASDAQ_READONLY_PROBE',JSON.stringify({contract:live[0].ticker,contractCount:live.length,candles:bars.length,ok:bars.length>0}));
   }catch(err){console.warn('MASSIVE_NASDAQ_READONLY_PROBE_FAILED',String(err.message||err).slice(0,90))}
  }
 },5000);
 // Independent round settlement loop: runs even when members close their browsers.
 // Each order is still settled by the authenticated, transaction-safe server route.
 if(process.env.KM_SERVICE_MODE!=='admin'&&process.env.KM_CFD_SETTLEMENT_WORKER_ENABLED==='true'){
  const secret=process.env.CRON_SECRET;
  if(!secret||secret.length<24)console.error('CFD_SETTLEMENT_WORKER_MISCONFIGURED');
  else{
   let running=false,ticks=0;
   const settleOnce=async()=>{
    if(running)return;
    running=true;
    try{
     const res=await fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/internal/cfd-settle',{
      headers:{authorization:'Bearer '+secret},cache:'no-store',signal:AbortSignal.timeout(45000)});
     const data=await res.json().catch(()=>({}));
     if(!res.ok)console.error('CFD_SETTLEMENT_WORKER_HTTP',res.status);
     else if(data.settled||data.failed||data.remaining||++ticks===1||ticks%15===0)
      console.log('CFD_SETTLEMENT_WORKER_CYCLE',JSON.stringify({settled:data.settled||0,failed:data.failed||0,remaining:data.remaining||0,oldestDelaySeconds:data.oldestDelaySeconds||0}));
    }catch(err){console.error('CFD_SETTLEMENT_WORKER_REQUEST_FAILED',String(err.code||err.message||'ERROR').slice(0,90))}
    finally{running=false}
   };
   console.log('CFD_SETTLEMENT_WORKER_STARTED','interval_ms=4000');
   setTimeout(settleOnce,8000).unref();
   setInterval(settleOnce,4000).unref();
  }
 }
 if(process.env.KM_SERVICE_MODE==='admin'){
  setTimeout(()=>require('./hfm-telegram-bootstrap.cjs').run().catch(err=>console.error('HFM_TG_BOOTSTRAP_ERROR',String(err.code||err.message).slice(0,80))),6000).unref();
  let dispatchBusy=false;
  const dispatchOnce=async()=>{
   const secret=process.env.HFM_TELEGRAM_WEBHOOK_SECRET;
   if(dispatchBusy||!secret||secret.length<16)return;
   dispatchBusy=true;
   try{
    const response=await fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/telegram/dispatch',{
     headers:{authorization:'Bearer '+secret},signal:AbortSignal.timeout(20000),cache:'no-store'});
    if(!response.ok)console.error('HFM_TG_DISPATCH_STATUS',response.status);
   }catch(err){console.error('HFM_TG_DISPATCH_POLL_FAILED',String(err.code||err.message).slice(0,80))}
   finally{dispatchBusy=false}
  };
  setTimeout(dispatchOnce,12000).unref();
  setInterval(dispatchOnce,12000).unref();
 }
 require('./hfm-ipo-sync.cjs').start();
 process.argv[1]=require.resolve('next/dist/bin/next');process.argv.splice(2,0,'start');require(process.argv[1]);
})().catch(e=>{console.error('Startup failed',e.code||e.name);process.exit(1)});
