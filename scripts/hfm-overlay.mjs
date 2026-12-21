import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const logo="hfm-korea-original-logo.png";
assert(existsSync('public/assets/brand/'+logo));
for(const path of readdirSync('src',{recursive:true}).filter(p=>/\.(tsx?|jsx?|css)$/.test(p))){
 const file='src/'+path,original=readFileSync(file,'utf8');
 let s=original.replaceAll('partner.meta5ft.com','hfm-02-admin-production.up.railway.app').replaceAll('admin.meta5ft.com','hfm-02-admin-production.up.railway.app').replaceAll('meta5ft.com','hfm-02-web-production.up.railway.app').replaceAll('meta5ft-logo.svg',logo);
 if(path==='proxy.ts'){
 s=s.replace(/const partnerHost=.*?;/,'const partnerHost=false;').replace('const path=req.nextUrl.pathname,',`
 const pass=process.env.HFM_PREVIEW_PASSWORD;
 if(req.nextUrl.pathname==='/hfm-ready')return new NextResponse(pass?'ready':'starting',{status:pass?200:503});
 if(!pass||req.headers.get('authorization')!=='Basic '+btoa('preview:'+pass))return new NextResponse('Private preview',{status:401,headers:{'WWW-Authenticate':'Basic realm="HFM 02"','Cache-Control':'no-store'}});
 const path=req.nextUrl.pathname,`);
 assert(s.includes('Private preview'));
 }
 if(path==='app/opengraph-image.tsx'){
 s=s.replace(/ const svg=.*\n const logo=.*;/,' const logo="data:image/png;base64,"+readFileSync(join(process.cwd(),"public/assets/brand/'+logo+'")).toString("base64");').replace('>META5FT</div>','>HFM KOREA</div>').replaceAll('META5FT','HFM KOREA · DEMO');
 assert(s.includes('data:image/png'));
 }
 if(path==='app/layout.tsx')s=s.replaceAll('META5FT 공식','HFM KOREA 테스트').replace('META5FT |','HFM KOREA 테스트 |').replace('<body>','<body><div style={{position:"fixed",bottom:0,right:0,zIndex:2147483647,pointerEvents:"none",background:"#142339",color:"white",fontSize:11,padding:"2px 8px"}}>내부 테스트 · 모의거래</div>');
 if(path==='components/CfdShareCard.tsx')s=s.replaceAll('CONFIRMED TRADE','DEMO').replaceAll('META5FT','HFM KOREA');
 if(s!==original)writeFileSync(file,s);
}
console.log('HFM preview branding and routing verified');
