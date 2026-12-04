import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const source=(path)=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const signup=source("src/lib/auth.ts");
const signupRoute=source("src/app/api/auth/register/route.ts");
const referrals=source("src/app/partner/referrals/page.tsx");
const api=source("src/app/api/admin/referrals/route.ts");
const proxy=source("src/proxy.ts");
const cfd=source("src/app/api/cfd/orders/route.ts");
const share=source("src/components/CfdShareCard.tsx");
const checks=[
 ["signup initializes organization schema",()=>assert.match(signup,/export async function register\(input:Signup\)\{await init\(\);await \(await import\("@\/lib\/ensure-organizations"\)\)\.ensureOrganizationSchema\(\)/)],
 ["signup preserves referral attribution and history",()=>{assert.match(signup,/INSERT INTO km_member_attributions/);assert.match(signup,/INSERT INTO km_member_attribution_history/);}],
 ["signup invalid referral is user-facing",()=>assert.match(signupRoute,/code==="INVALID_REFERRAL"/)],
 ["signup failure gets logged",()=>assert.match(signupRoute,/META5FT_SIGNUP_FAILED/)],
 ["signup requests are validated before a per-account rate check",()=>{assert.match(signupRoute,/signup-account-v2/);assert.match(signupRoute,/signup-ip-v2/);assert.doesNotMatch(signupRoute,/signup-ip",clientIp,5,3600/);assert.ok(signupRoute.indexOf("if(b.consent!==true)")<signupRoute.indexOf("signup-account-v2"));}],
 ["referral URL points to META5FT",()=>{assert.match(referrals,/https:\/\/meta5ft\.com\/auth\?ref=/);assert.doesNotMatch(referrals,/hfmtrade\.co\.kr/);}],
 ["HQ can issue a referral code to a selected agent",()=>{assert.match(api,/const isHq=a\.role==="ADMIN"/);assert.match(api,/body\.organizationId/);assert.match(api,/randomBytes\(5\)/);}],
 ["public partner links redirect to partner site",()=>assert.match(proxy,/https:\/\/partner\.meta5ft\.com/)],
 ["CFD order does not block concurrent positions",()=>assert.doesNotMatch(cfd,/ACTIVE_ORDER_EXISTS|km_cfd_one_active_per_member ON/)],
 ["trade card uses META5FT branding",()=>{assert.match(share,/assets\/brand\/meta5ft-logo\.svg/);assert.doesNotMatch(share,/hfm-korea-original-logo/);}]
];
for(const [name,test] of checks){try{test();console.log("PASS",name)}catch(error){console.error("FAIL",name);throw error}}
console.log(`META5FT regression checks: ${checks.length} passed`);
