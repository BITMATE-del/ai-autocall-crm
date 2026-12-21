import {readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
const logo="hfm-korea-original-logo.png";
assert(existsSync('public/assets/brand/'+logo));
for(const path of readdirSync('src',{recursive:true}).filter(p=>/\.(tsx?|jsx?|css)$/.test(p))){
 const file='src/'+path,original=readFileSync(file,'utf8');
 let s=original.replaceAll('partner.meta5ft.com','hfm-02-admin-production.up.railway.app').replaceAll('admin.meta5ft.com','hfm-02-admin-production.up.railway.app').replaceAll('meta5ft.com','hfm-02-web-production.up.railway.app').replaceAll('meta5ft-logo.svg',logo);
 if(path==='proxy.ts'){
 s=s.replace(/const partnerHost=.*?;/,'const partnerHost=false;').replace('const path=req.nextUrl.pathname,',`
 if(req.nextUrl.pathname==='/hfm-ready')return new NextResponse('ready',{status:200});
 const path=req.nextUrl.pathname,`);
 assert(s.includes('hfm-ready'));
 }
 if(path==='app/opengraph-image.tsx'){
 s=s.replace(/ const svg=.*\n const logo=.*;/,' const logo="data:image/png;base64,"+readFileSync(join(process.cwd(),"public/assets/brand/'+logo+'")).toString("base64");').replace('>META5FT</div>','>HFM KOREA</div>').replaceAll('META5FT','HFM KOREA');
 assert(s.includes('data:image/png'));
 }
 if(path==='app/layout.tsx')s=s.replaceAll('META5FT 공식','HFM KOREA').replace('META5FT |','HFM KOREA |');
 if(path==='components/CfdShareCard.tsx')s=s.replaceAll('META5FT','HFM KOREA');
 if(s!==original)writeFileSync(file,s);
}
console.log('HFM branding and routing verified');
