const {Client}=require('pg'),{randomBytes,createHmac}=require('node:crypto');
(async()=>{
 const url=process.env.DATABASE_URL;
 if(!url || new URL(url).hostname!=='postgres.railway.internal' || process.env.RAILWAY_PROJECT_ID!=='4ae2f211-7bd6-4329-9465-534a051b1f5a') throw Error('Expected dedicated HFM database');
 const c=new Client({connectionString:url});await c.connect();
 await c.query('BEGIN');
 await c.query('SELECT pg_advisory_xact_lock(920113)');
 await c.query('CREATE TABLE IF NOT EXISTS hfm_preview_access (id int PRIMARY KEY, preview_password text NOT NULL, admin_initial_password text NOT NULL)');
 const secret=()=>randomBytes(24).toString('hex');
 await c.query('INSERT INTO hfm_preview_access VALUES (1,$1,$2) ON CONFLICT DO NOTHING',[secret(),secret()]);
 const {rows:[access]}=await c.query('SELECT * FROM hfm_preview_access WHERE id=1');
 await c.query('COMMIT');await c.end();
 const derive=(purpose)=>createHmac('sha256',url).update('hfm02/'+purpose).digest('hex');
 process.env.SESSION_SECRET ||= derive('session');
 process.env.ACCOUNT_ENCRYPTION_KEY_V2 ||= derive('account');
 process.env.HFM_PREVIEW_PASSWORD=access.preview_password;
 if(process.env.KM_SERVICE_MODE==='admin')process.env.KM_ADMIN_INITIAL_PASSWORD ||= access.admin_initial_password;
 setTimeout(async()=>{
  const base='http://127.0.0.1:'+process.env.PORT;
  const admin=process.env.KM_SERVICE_MODE==='admin';
  const paths=admin?['/admin','/partner/login']:['/','/auth','/assets/brand/hfm-korea-original-logo.png','/api/stocks/quote?symbol=005930','/api/crypto/markets','/api/commodities/health'];
  await Promise.all(paths.map(async path=>{
   try {
    const r=await fetch(base+path,{redirect:'manual',headers:{Authorization:'Basic '+Buffer.from('preview:'+access.preview_password).toString('base64')},signal:AbortSignal.timeout(20000)});
    let result=r.headers.get('content-type')?.split(';')[0];
    if(path.startsWith('/api/')){
     const j=await r.json();
     result=j.quote?.price>0?'stock quote '+j.quote.asOf:j.markets?'coins '+j.markets.filter(m=>m.price>0).length:j.statuses?.[0]?.quoteAvailable?'gold quote '+j.statuses[0].asOf:'unavailable';
    }else if(result==='text/html'){const html=await r.text();result='logo='+html.includes('hfm-korea-original-logo.png')}
    console.log('HFM02_CHECK',path,r.status,result)
   }catch{ console.log('HFM02_CHECK',path,'failed') }
  }));
 },5000);
 process.argv[1]=require.resolve('next/dist/bin/next');process.argv.splice(2,0,'start');require(process.argv[1]);
})().catch(e=>{console.error('Startup failed',e.code||e.name);process.exit(1)});
