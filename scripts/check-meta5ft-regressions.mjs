import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const source=(path)=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const signup=source("src/lib/auth.ts");
const signupRoute=source("src/app/api/auth/register/route.ts");
const signupForm=source("src/app/auth/page.tsx");
const signupApprovalSchema=source("src/lib/signup-approval.ts");
const signupApprovalActions=source("src/lib/signup-approval-actions.ts");
const signupApprovalUi=source("src/components/SignupApprovals.tsx");
const loginRoute=source("src/app/api/auth/login/route.ts");
const passwordChange=source("src/app/api/account/password/route.ts");
const adminResetPassword=source("src/app/api/admin/members/reset-password/route.ts");
const adminMembersPage=source("src/app/admin/members/page.tsx");
const adminMembersApi=source("src/app/api/admin/members/route.ts");
const referrals=source("src/app/partner/referrals/page.tsx");
const api=source("src/app/api/admin/referrals/route.ts");
const proxy=source("src/proxy.ts");
const cfd=source("src/app/api/cfd/orders/route.ts");
const cfdPage=source("src/app/cfd/page.tsx");
const metalFeed=source("src/lib/metal-feed.ts");
const goldHealth=source("src/app/api/commodities/health/route.ts");
const share=source("src/components/CfdShareCard.tsx");
const fillTimeAdmin=source("src/app/api/admin/stock-fill-times/route.ts");
const fillTimePartnerApi=source("src/app/api/partner/stock-fill-times/route.ts");
const fillTimePartnerUi=source("src/app/partner/stock-fill-times/page.tsx");
const orgAccess=source("src/lib/org-access.ts");
const adminPermissionUi=source("src/app/admin/organization-permissions/page.tsx");
const orgPermissionApi=source("src/app/api/admin/organization-permissions/route.ts");
const partnerShell=source("src/components/PartnerShell.tsx");
const fillTimeSchema=source("src/lib/stock-fill-time-correction.ts");
const fillTimeUi=source("src/app/admin/stock-fill-times/page.tsx");
const fillTimeTrades=source("src/app/api/stocks/trade/route.ts");
const memberPage=source("src/app/page.tsx");
const memberMypage=source("src/app/assets/page.tsx");
const memberAssetsApi=source("src/app/api/assets/route.ts");
const metaLayout=source("src/app/layout.tsx");
const metaPreview=source("src/app/opengraph-image.tsx");
const stockSchema=source("src/lib/stock-event.ts");
const stockOrders=source("src/lib/stock-trade-engine.ts");
const memberStockTrade=source("src/app/api/stocks/trade/route.ts");
const adminStockExecutionApi=source("src/app/api/admin/stock-executions/route.ts");
const partnerStockExecutionApi=source("src/app/api/partner/stock-executions/route.ts");
const partnerStockExecutionUi=source("src/app/partner/stock-executions/page.tsx");
const partnerHome=source("src/app/partner/page.tsx");
const adminStockExecutionUi=source("src/app/admin/stock-executions/page.tsx");
const adminShell=source("src/app/admin/shell.tsx");
const adminStockHoldings=source("src/app/api/admin/stock-position-corrections/route.ts");
const adminPurchaseHoldings=source("src/app/api/admin/purchase-corrections/route.ts");
const adminPurchaseUi=source("src/app/admin/purchase-corrections/page.tsx");
const adminGrants=source("src/app/api/admin/stock-events/route.ts");
const partnerGrants=source("src/app/api/partner/stock-events/route.ts");
const adminGrantUi=source("src/app/admin/stock-events/page.tsx");
const partnerGrantUi=source("src/app/partner/stock-events/page.tsx");
const activitySchema=source("src/lib/member-activity.ts");
const activityApi=source("src/app/api/member-activity/route.ts");
const activityTracker=source("src/components/MemberActivityTracker.tsx");
const loginActivityRoute=source("src/app/api/auth/login/route.ts");
const adminMemberLogsApi=source("src/app/api/admin/member-logs/route.ts");
const adminMemberLogsUi=source("src/app/admin/member-logs/page.tsx");
const adminMemberShell=source("src/app/admin/shell.tsx");
const partnerMemberLogsApi=source("src/app/api/partner/member-logs/route.ts");
const partnerMemberLogsPage=source("src/app/partner/member-logs/page.tsx");
const memberLogsQuery=source("src/lib/member-logs-query.ts");
const memberLogPermissionApi=source("src/app/api/admin/organization-permissions/route.ts");
const partnerMemberShell=source("src/components/PartnerShell.tsx");
const memberStockPage=source("src/app/page.tsx");
const memberStockCatalog=source("src/app/api/stocks/catalog/route.ts");
const fundingVisibilitySchema=source("src/lib/funding-visibility.ts");
const fundingAdminApi=source("src/app/api/admin/funding/route.ts");
const fundingAdminPage=source("src/app/admin/funding/page.tsx");
const memberFundingApi=source("src/app/api/funding/route.ts");
const memberStockResultsApi=source("src/app/api/stocks/results/route.ts");
const preciseCryptoSettlement=source("src/lib/cfd-crypto-settlement.ts");
const correctionVerifier=source("src/lib/cfd-correction-verify.ts");
const cfdWorker=source("src/app/api/internal/cfd-settle/route.ts");
const activeCorrection=source("src/lib/cfd-active-overrides.ts");
const adminSupportApi=source("src/app/api/admin/support/route.ts");
const partnerSupportApi=source("src/app/api/partner/support/route.ts");
const adminSupportUi=source("src/app/admin/support/page.tsx");
const partnerSupportUi=source("src/app/partner/support/page.tsx");
const hqCfdCorrectionUi=source("src/app/admin/cfd-corrections/page.tsx");
const partnerCfdCorrectionUi=source("src/app/partner/cfd-corrections/page.tsx");
const checks=[
 ["CFD headquarters apply always responds and shows validation or API failure within modal",()=>{
  assert.ok(hqCfdCorrectionUi.includes('setReason("담당자 직접 판정보정")'));
  assert.ok(hqCfdCorrectionUi.includes('onClick={submitCorrection}'));
  assert.ok(hqCfdCorrectionUi.includes('disabled={busy} onClick={submitCorrection}'));
  assert.ok(hqCfdCorrectionUi.includes('role="alert"'));
  assert.ok(hqCfdCorrectionUi.includes('setFormError("정정 사유를 "+min+"자 이상 입력해 주세요.")'));
  assert.ok(hqCfdCorrectionUi.includes('selected.status==="SETTLED"&&!preview'));
  assert.ok(hqCfdCorrectionUi.includes('void call(true);return'));
  assert.ok(hqCfdCorrectionUi.includes('진행 중 판정보정 저장 실패'));
 }],
 ["CFD correction buttons show an accessible dialog in HQ and partner portals",()=>{
   for(const page of [hqCfdCorrectionUi,partnerCfdCorrectionUi]){
    assert.ok(page.includes('createPortal('));
    assert.ok(page.includes('document.body)'));
    assert.ok(page.includes('role="dialog"'));
    assert.ok(page.includes('onClick={()=>open(o)}'));
    assert.ok(page.includes('zIndex:2147483000'));
   }
   assert.ok(hqCfdCorrectionUi.includes('사유 5자 이상'));
   assert.ok(partnerCfdCorrectionUi.includes('정산 후 10자 이상'));
 }],

 ["support inquiries show registered name beside ID for headquarters and authorized partners",()=>{
  assert.ok(adminSupportApi.includes("p.legal_name FROM km_support_tickets"));
  assert.ok(partnerSupportApi.includes("p.legal_name FROM km_support_tickets"));
  assert.ok(adminSupportApi.includes("LEFT JOIN km_member_profiles p ON p.user_id=t.user_id"));
  assert.ok(partnerSupportApi.includes("LEFT JOIN km_member_profiles p ON p.user_id=t.user_id"));
  assert.ok(partnerSupportApi.includes("const scope="));
  assert.ok(adminSupportUi.includes('t.legal_name?.trim()'));
  assert.ok(partnerSupportUi.includes('t.legal_name?.trim()'));
  assert.ok(partnerSupportUi.includes('selected.legal_name?.trim()'));
 }],

 ["GOLD settles on its expiry minute with published 1min candle",()=>{
  assert.ok(metalFeed.includes('Date.now()<targetClose+5000'));
  assert.ok(metalFeed.includes('bars.find(x=>x.at===targetOpen)'));
  assert.ok(metalFeed.includes('await metalCandles(symbol,targetOpen-5*60000,targetClose,true)'));
  assert.ok(metalFeed.includes('SETTLEMENT_CANDLE_NOT_PUBLISHED'));
  assert.ok(correctionVerifier.includes('expiry>Date.now()-5000'));
 }],
 ["CFD maturity result settlement is deduplicated, batched and not held for 30 seconds",()=>{
  assert.ok(cfd.includes("settlementInFlight"));
  assert.ok(cfd.includes("Date.now()+2500"));
  assert.ok(cfd.includes("ORDER BY expires_at LIMIT 8"));
  assert.ok(cfd.includes("Promise.all(pending.rows.map(async"));
  assert.ok(cfdPage.includes("setInterval(()=>void refresh(),3000)"));
  assert.ok(!cfdPage.includes("if(ready&&active.some(t=>t.endAt<=now))void refresh()"));
 }],

 ["CFD close and correction verify share the same expiry-bounded verified trade",()=>{
  assert.ok(cfd.includes("cryptoSettlement(symbol,expiry,duration)"));
  assert.ok(correctionVerifier.includes("cryptoSettlement(order.symbol,expiry"));
  assert.ok(preciseCryptoSettlement.includes("/api/v3/aggTrades"));
  assert.ok(preciseCryptoSettlement.includes('url.searchParams.set("endTime",String(Math.floor(expiry)))'));
  assert.ok(!preciseCryptoSettlement.includes('url.searchParams.set("startTime"'));
  assert.ok(preciseCryptoSettlement.includes("Number((v as {T:number}).T)<=expiry"));
  assert.ok(preciseCryptoSettlement.includes("Number((v as {T:number}).T)>=expiry-10000"));
  assert.ok(cfdWorker.includes("getActiveSettlementDecision"));
  assert.ok(cfd.includes("getActiveSettlementDecision"));
  assert.ok(activeCorrection.includes('desired!=="WIN"&&desired!=="LOSS"'));
  assert.ok(activeCorrection.includes('desired==="WIN"?Math.floor(amount*1.95):0'));
 }],

 ["member stock results use corrected execution time rather than correction request timestamp",()=>{
  assert.ok(memberStockResultsApi.includes("ensureStockFillTimeCorrectionSchema()"));
  assert.ok(memberStockResultsApi.includes("COALESCE(t.corrected_at,o.created_at) AS displayed_at"));
  assert.ok(memberStockResultsApi.includes("settledAt:t.displayed_at"));
  assert.ok(memberStockResultsApi.includes("ORDER BY created_at DESC,id DESC LIMIT 1"));
  assert.ok(!memberStockResultsApi.includes("settledAt:t.created_at"));
 }],

 ["archived funding request is absent from member history while wallet ledger remains intact",()=>{
  assert.ok(memberFundingApi.includes("ensureFundingVisibility()"));
  assert.ok(memberFundingApi.includes("LEFT JOIN km_funding_admin_visibility v ON v.request_id=f.id"));
  assert.ok(memberFundingApi.includes("COALESCE(v.hidden,FALSE)=FALSE"));
  assert.ok(memberFundingApi.includes("WHERE f.user_id=$1"));
  assert.ok(!memberFundingApi.includes("DELETE FROM km_funding_requests"));
 }],
 ["HQ funding history hide/restore never modifies original balances or requests",()=>{
  assert.ok(fundingAdminApi.includes('role.rows[0]?.role!=="SUPER_ADMIN"'));
  assert.ok(fundingAdminApi.includes("PENDING_CANNOT_BE_HIDDEN"));
  assert.ok(fundingAdminApi.includes("km_funding_admin_visibility_audit"));
  assert.ok(fundingAdminApi.includes("ON CONFLICT(request_id)"));
  assert.ok(fundingVisibilitySchema.includes("REFERENCES km_funding_requests(id) ON DELETE RESTRICT"));
  assert.ok(!fundingAdminApi.includes("DELETE FROM km_funding_requests"));
  assert.ok(!fundingAdminApi.includes("DELETE FROM km_krw_ledger"));
  assert.ok(fundingAdminPage.includes("숨긴 내역 보기"));
  assert.ok(fundingAdminPage.includes("목록 숨김"));
  assert.ok(fundingAdminPage.includes("복원"));
 }],

 ["member stock results display resolved names with their original codes",()=>{
  assert.ok(memberStockPage.includes("stockHistoryLabel(t.symbol)"));
  assert.ok(memberStockPage.includes("stockHistoryLabel(o.symbol)"));
  assert.ok(memberStockPage.includes('found+" ("+code+")"'));
  assert.ok(memberStockCatalog.includes("requestedCodes"));
  assert.ok(memberStockCatalog.includes("const names=Object.fromEntries"));
 }],

 ["partner member logs require granted permission",()=>{assert.ok(partnerMemberLogsApi.includes('permitted(actor,"MEMBER_ACTIVITY_VIEW")'));assert.ok(partnerMemberLogsApi.includes('actor.role==="ADMIN"'));assert.ok(partnerMemberLogsApi.includes("actor.id,role:actor.role,org:actor.org"));}],
 ["agent and sub-HQ log lists and details use database scope",()=>{assert.ok(memberLogsQuery.includes("ma.agent_id=$3"));assert.ok(memberLogsQuery.includes("ma.sub_hq_id=$4"));assert.ok(memberLogsQuery.includes("JOIN km_referral_codes rc"));assert.ok(memberLogsQuery.includes("rc.agent_id=$3"));assert.ok(memberLogsQuery.includes("rc.organization_id=$4"));assert.ok(memberLogsQuery.includes("WHERE u.id=$1"));assert.ok(memberLogsQuery.includes("MEMBER_NOT_FOUND_OR_OUT_OF_SCOPE"));assert.ok(memberLogsQuery.includes("NOT EXISTS(SELECT 1 FROM km_organization_members"));}],
 ["partner log permissions can be delegated and UI stays partner scoped",()=>{assert.ok(partnerMemberShell.includes('href:"/partner/member-logs"'));assert.ok(partnerMemberShell.includes('permission:"MEMBER_ACTIVITY_VIEW"'));assert.ok(partnerMemberLogsPage.includes('scope="partner"'));assert.ok(adminMemberLogsUi.includes('api="/api/"+scope+"/member-logs"'));assert.ok(memberLogPermissionApi.includes('"MEMBER_ACTIVITY_VIEW"].includes(key)'));}],

 ["signup initializes organization schema",()=>{assert.match(signup,/export async function register\(input:Signup\)/);assert.match(signup,/ensureOrganizationSchema\(\)/);assert.match(signup,/if\(!input\.referral\?\.trim\(\)/);}],
 ["signup preserves referral attribution and history",()=>{assert.match(signup,/INSERT INTO km_member_attributions/);assert.match(signup,/INSERT INTO km_member_attribution_history/);}],
 ["signup invalid referral is user-facing",()=>assert.match(signupRoute,/code==="INVALID_REFERRAL"/)],
 ["new registrations require active referral code at UI and server",()=>{assert.match(signupRoute,/if\(!referral\)return fail/);assert.match(signupForm,/추천코드 \(필수\)/);assert.match(signupForm,/if\(!form\.referrer\.trim\(\)\)/);assert.match(signup,/if\(input\.referral\)/);assert.match(signup,/code\.status!=="ACTIVE"/);}],
 ["signup failure gets logged",()=>assert.match(signupRoute,/META5FT_SIGNUP_FAILED/)],
 ["signup form uses descriptive field checks instead of browser pattern prompts",()=>{assert.match(signupForm,/<form onSubmit=\{submit\} noValidate>/);assert.match(signupForm,/아이디는 영문·숫자·밑줄/);assert.match(signupForm,/생년월일은 19901001처럼/);assert.doesNotMatch(signupForm,/pattern="/);assert.doesNotMatch(signupForm,/\\\\d\{8\}/);}],
 ["signup requests are validated before a per-account rate check",()=>{assert.match(signupRoute,/signup-account-v2/);assert.match(signupRoute,/signup-ip-v2/);assert.doesNotMatch(signupRoute,/signup-ip",clientIp,5,3600/);assert.ok(signupRoute.indexOf("if(b.consent!==true)")<signupRoute.indexOf("signup-account-v2"));}],
  ["new signup requires manual approval and normal bank account",()=>{assert.match(signup,/INSERT INTO km_signup_approvals\(user_id,status(?:,signup_ip)?\) VALUES\(\$1,'PENDING'(?:,\$2)?\)/);assert.match(signupRoute,/status:"PENDING"/);assert.doesNotMatch(signupRoute,/createSession\(u\)/);assert.match(signupRoute,/password.length<6/);assert.match(signupForm,/form.password.length<6/);assert.match(signupForm,/회원가입이 접수되었습니다/);assert.match(signup,/seal\(input.account\)/);}],
 ["pending and rejected applicants cannot log in",()=>{assert.match(loginRoute,/SIGNUP_APPROVAL_PENDING/);assert.match(loginRoute,/SIGNUP_APPROVAL_REJECTED/);assert.match(signup,/approval\.rows\[0\]\?\.status==="PENDING"/);assert.match(signup,/approval\.rowCount&&approval\.rows\[0\]\?\.status!=="APPROVED"/);}],
 ["member password change verifies persistence and clears stale lockouts",()=>{assert.match(passwordChange,/bcrypt.compare\(next,stored\)/);assert.match(passwordChange,/clearThrottle\("login-fail-v2"/);assert.match(loginRoute,/throttleStatus\("login-fail-v2"/);assert.match(loginRoute,/clearThrottle\("login-fail-v2"/);assert.match(signup,/lower\(username\)=lower\(\$1\)/);}],
 ["admin can update member account number securely",()=>{assert.match(adminMembersPage,/\["계좌번호",account,setAccount\]/);assert.match(adminMembersPage,/Object\.assign\(payload,\{name,bank,holder,referral,account\}\)|Object\.assign\(payload,\{name,bank,account,holder,referral\}\)/);assert.match(adminMembersApi,/seal\(account\)/);assert.match(adminMembersApi,/account_ciphertext=\$6,bank_verified=FALSE/);assert.match(adminMembersApi,/accountNumberChanged/);assert.doesNotMatch(adminMembersApi,/after:\{[^}]*account_ciphertext/);}],
 ["admin can set a new password without revealing stored hashes",()=>{assert.match(adminResetPassword,/chosenPassword=b\?\.newPassword/);assert.match(adminResetPassword,/bcrypt\.hash\(password,12\)/);assert.match(adminResetPassword,/bcrypt\.compare\(password,persisted\)/);assert.match(adminResetPassword,/ADMIN_CHOSEN_NEW_PASSWORD/);assert.match(adminResetPassword,/clearThrottle\("login-fail-v2"/);assert.doesNotMatch(adminResetPassword,/SELECT .*password_hash.*AS password/);assert.match(adminMembersPage,/showNewMemberPassword\?"text":"password"/);assert.match(adminMembersPage,/입력한 비밀번호로 변경/);assert.match(adminMembersPage,/현재 비밀번호는 암호화되어 확인할 수 없습니다/);}],
 ["admin reset provides secure transferable credentials",()=>{assert.match(adminResetPassword,/temporaryPassword:password/);assert.match(adminMembersPage,/회원 전달용 안내 복사/);assert.match(adminMembersPage,/임시 비밀번호/);}],
 ["existing users remain active",()=>assert.match(signupApprovalSchema,/Pre-existing users remain approved/)],
 ["sales approvals are strictly scoped and audited",()=>{assert.match(signupApprovalActions,/ma\.agent_id/);assert.match(signupApprovalActions,/ma\.sub_hq_id/);assert.match(signupApprovalActions,/ownership\.agent_id!==actor\.id/);assert.match(signupApprovalActions,/ownership\.sub_hq_id!==actor\.org/);assert.match(signupApprovalActions,/INSERT INTO km_signup_approval_audit/);assert.match(signupApprovalActions,/ALREADY_DECIDED/);}],
 ["approval UI supports accept and reject",()=>{assert.match(signupApprovalUi,/APPROVED/);assert.match(signupApprovalUi,/REJECTED/);assert.match(signupApprovalUi,/승인 대기/);}],
 ["signup application detail is scoped, decrypted on demand and never includes passwords",()=>{assert.match(signupApprovalActions,/detailId=new URL\(req.url\).searchParams.get\("userId"\)/);assert.match(signupApprovalActions,/a.user_id=\$1 AND \$\{scope.sql\}/);assert.match(signupApprovalActions,/phone=unseal\(row.phone_ciphertext\)/);assert.match(signupApprovalActions,/account=unseal\(row.account_ciphertext\)/);assert.match(signupApprovalActions,/no-store, private/);assert.doesNotMatch(signupApprovalActions,/password_hash/);}],
  ["signup application review shows bank account with approval actions",()=>{for(const field of ["생년월일","전화번호","추천코드","은행","계좌번호","신청서 확인","가입 승인","가입 거절"])assert.ok(signupApprovalUi.includes(field));assert.match(signupApprovalUi,/detail.status==="PENDING"/);}],

 ["referral URL points to META5FT",()=>{assert.match(referrals,/https:\/\/toli-web-production\.up\.railway\.app\/auth\?ref=/);assert.doesNotMatch(referrals,/hfmtrade\.co\.kr/);}],
 ["HQ can issue a referral code to a selected agent",()=>{assert.match(api,/const isHq=a\.role==="ADMIN"/);assert.match(api,/body\.organizationId/);assert.match(api,/randomBytes\(5\)/);}],
 ["public partner links redirect to partner site",()=>assert.match(proxy,/https:\/\/toli-admin-production\.up\.railway\.app/)],
 ["gold trade guards remain effective without leaking internal feed configuration to members",()=>{assert.doesNotMatch(cfdPage,/골드 시세 API 미연결|Twelve Data 시세 연결/);assert.match(cfdPage,/현재 골드 거래를 이용할 수 없습니다/);assert.match(cfdPage,/disabled=\{orderBusy\|\|!ready\|\|!roundOpen\|\|\(!extra&&price<=0\)\}/);assert.match(cfdPage,/getCfdRound\(now,duration\)/);assert.match(cfd,/ROUND_CLOSED/);assert.match(cfdPage,/if\(extra&&!metalQuotes\[symbol\]\?\.tradeEnabled\)/);assert.match(metalFeed,/if\(!key\)throw Error\("FEED_NOT_CONFIGURED"\)/);assert.match(goldHealth,/tradeEnabled:process.env.KM_METALS_TRADING_ENABLED==="true"/);assert.match(cfd,/if\(process.env.KM_METALS_TRADING_ENABLED!=="true"\)/);}],
 ["CFD order does not block concurrent positions",()=>assert.doesNotMatch(cfd,/ACTIVE_ORDER_EXISTS|km_cfd_one_active_per_member ON/)],
 ["HQ can selectively grant stock events to agents under sub-HQ",()=>{assert.match(orgPermissionApi,/\["STOCK_EVENT_GRANT","STOCK_TRADE_EXECUTION","MEMBER_ACTIVITY_VIEW"\]\.includes\(key\)/);assert.match(orgPermissionApi,/parent\.id,key,a\.id/);assert.match(orgPermissionApi,/km_permission_change_logs/);assert.match(adminPermissionUi,/주식 이벤트 지급 권한은 부본사·영업자/);}],
 ["agent stock gift access remains permission and org scoped",()=>{assert.match(partnerGrants,/permitted\(a,"STOCK_EVENT_GRANT"\)/);assert.match(partnerGrants,/memberInScope\(actor,id\)/);assert.match(partnerGrants,/memberInScope\(actor,g\.user_id\)/);}],
 ["event grants retain legacy 21-day locks",()=>assert.match(stockSchema,/lockup_days INTEGER NOT NULL DEFAULT 21/)],
 ["event grant APIs enforce configurable lockup",()=>{for(const s of [adminGrants,partnerGrants]){assert.match(s,/INVALID_LOCKUP_DAYS/);assert.match(s,/lockup_days\) VALUES/);assert.match(s,/lockupDays\]\)/);}}],
 ["event grant UI exposes and submits lockup days",()=>{for(const s of [adminGrantUi,partnerGrantUi]){assert.match(s,/락업기간 \(일\)/);assert.match(s,/lockupDays\}\)/);assert.match(s,/g\.lockup_days/);}}],
 ["admin holdings can search member real names without changing position editing",()=>{for(const sql of [adminStockHoldings,adminPurchaseHoldings]){assert.match(sql,/LEFT JOIN km_member_profiles mp ON mp.user_id=u.id/);assert.match(sql,/mp.legal_name ILIKE/);assert.match(sql,/u.username ILIKE/);}assert.match(adminPurchaseUi,/이름\(실명\)/);assert.match(adminPurchaseUi,/o.legal_name/);assert.match(adminPurchaseUi,/selected.legal_name/);}],
 ["admin and member use same stock settlement engine",()=>{assert.match(memberStockTrade,/executeStockOrder\(req,u.id\)/);assert.match(adminStockExecutionApi,/executeStockOrder\(tradeRequest,memberId,\{adminId:admin.id,reason\}\)/);assert.match(stockOrders,/export async function executeStockOrder/);assert.match(stockOrders,/getKrStockQuote\(symbol,true\)/);assert.match(stockOrders,/INSUFFICIENT_BALANCE/);assert.match(stockOrders,/STOCK_EVENT_LOCKED/);}],
 ["manual admin stock executions remain HQ-only and auditable",()=>{assert.match(adminStockExecutionApi,/role==="SUPER_ADMIN"/);assert.match(adminStockExecutionApi,/HEADQUARTERS_ONLY/);assert.match(adminStockExecutionApi,/MEMBER_NOT_APPROVED/);assert.match(adminStockExecutionApi,/MEMBER_NOT_FOUND_OR_STAFF/);assert.match(stockOrders,/CREATE TABLE IF NOT EXISTS km_admin_stock_orders/);assert.match(stockOrders,/INSERT INTO km_admin_stock_orders/);assert.match(stockOrders,/ORDER_ID_CONFLICT/);assert.match(stockOrders,/alreadyProcessed:true/);assert.match(adminStockExecutionUi,/관리자 대행 체결 기록/);assert.match(adminShell,/\/admin\/stock-executions/);}],
 ["partner stock execution is explicitly delegated and limited to assigned members",()=>{assert.match(orgAccess,/"STOCK_TRADE_EXECUTION"/);assert.match(adminPermissionUi,/STOCK_TRADE_EXECUTION:"회원 주식 매수·매도 체결"/);assert.match(partnerStockExecutionApi,/permitted\(actor,"STOCK_TRADE_EXECUTION"\)/);assert.match(partnerStockExecutionApi,/ma.agent_id=\$3/);assert.match(partnerStockExecutionApi,/ma.sub_hq_id=\$4/);assert.match(partnerStockExecutionApi,/ma.user_id=o.user_id/);assert.match(partnerStockExecutionApi,/executeStockOrder\(tradeRequest,memberId,/);assert.match(stockOrders,/permitted\(live,"STOCK_TRADE_EXECUTION"\)/);assert.match(stockOrders,/FROM km_member_attributions WHERE user_id=\$1 FOR SHARE/);assert.match(stockOrders,/error:"OUT_OF_SCOPE"/);}],
 ["partner stock execution menu and form require permission",()=>{assert.match(partnerShell,/permission:"STOCK_TRADE_EXECUTION"/);assert.match(partnerHome,/permission:"STOCK_TRADE_EXECUTION"/);assert.match(partnerStockExecutionUi,/scope="partner"/);assert.match(adminStockExecutionUi,/const api="\/api\/"\+scope\+"\/stock-executions"/);assert.match(adminStockExecutionUi,/scope="admin"/);}],
 ["manual unit price and display time are restricted to authorized stock-rescue orders",()=>{assert.match(stockOrders,/CUSTOM_EXECUTION_FORBIDDEN/);assert.match(stockOrders,/INVALID_MANUAL_PRICE/);assert.match(stockOrders,/INVALID_MANUAL_FILL_TIME/);assert.match(stockOrders,/provider:"ADMIN_SPECIFIED"/);assert.match(stockOrders,/specified_price_krw,specified_fill_at/);assert.match(stockOrders,/INSERT INTO km_stock_fill_time_corrections/);assert.match(stockOrders,/await c.query\("COMMIT"\)/);assert.match(stockOrders,/permitted\(live,"STOCK_TRADE_EXECUTION"\)/);assert.match(stockOrders,/INSUFFICIENT_BALANCE/);assert.match(stockOrders,/STOCK_EVENT_LOCKED/);}],
 ["admin and agent routes validate and report transparent custom execution fields",()=>{for(const api of [adminStockExecutionApi,partnerStockExecutionApi]){assert.match(api,/chosenPrice=b\?\.manualPriceKrw/);assert.match(api,/chosenTime=b\?\.manualFillAt/);assert.match(api,/specified_price_krw,a.specified_fill_at/);assert.match(api,/COALESCE\(a.specified_fill_at,o.created_at\) AS displayed_fill_at/)}assert.match(adminStockExecutionUi,/관리자 지정 단가/);assert.match(adminStockExecutionUi,/관리자 지정시각/);assert.match(adminStockExecutionUi,/manualPriceKrw:specified/);assert.match(adminStockExecutionUi,/manualFillAt:selectedTime/);assert.doesNotMatch(memberMypage,/관리자 지정 표시시각|관리자 지정 단가/);assert.doesNotMatch(memberMypage,/실제 체결 처리시각:|실제 처리:|관리자 지정 단가|관리자 지정 표시시각/);assert.doesNotMatch(memberStockTrade,/o.quote_source|correction_reason/);}],
 ["stock sell lock reads per-grant days",()=>{assert.match(fillTimeTrades,/lockup_days \* INTERVAL '1 day'/);assert.match(stockOrders,/Number\(g\.lockup_days\)\*86400000/);assert.doesNotMatch(stockOrders,/21\*86400000|INTERVAL '21 days'/);}],
 ["stock fill time corrections are append-only",()=>{assert.match(fillTimeSchema,/km_stock_fill_time_corrections/);assert.match(fillTimeAdmin,/INSERT INTO km_stock_fill_time_corrections/);assert.doesNotMatch(fillTimeAdmin,/UPDATE km_stock_internal_orders|SET created_at=/);}],
 ["partner fill time correction must be explicitly delegated",()=>{assert.match(orgAccess,/"STOCK_FILL_TIME_CORRECTION"/);assert.match(adminPermissionUi,/STOCK_FILL_TIME_CORRECTION:"주식 체결시각 정정"/);assert.match(fillTimePartnerApi,/permitted\(actor,"STOCK_FILL_TIME_CORRECTION"\)/);assert.match(partnerShell,/permission:"STOCK_FILL_TIME_CORRECTION"/);}],
 ["partner corrections remain scoped to assigned members",()=>{assert.match(fillTimePartnerApi,/km_member_attributions ma/);assert.match(fillTimePartnerApi,/sub_hq_id=\$2/);assert.match(fillTimePartnerApi,/SELECT 1 FROM km_member_attributions WHERE user_id=\$1/);assert.match(fillTimePartnerApi,/OUT_OF_SCOPE/);}],
 ["partner corrections use immutable original and audit both sides",()=>{assert.match(fillTimePartnerApi,/INSERT INTO km_stock_fill_time_corrections/);assert.match(fillTimePartnerApi,/\["BUY","SELL"\]\.includes\(order\.side\)/);assert.doesNotMatch(fillTimePartnerApi,/UPDATE km_stock_internal_orders/);assert.match(fillTimePartnerUi,/\/api\/partner\/stock-fill-times/);}],
 ["stock fill time corrections require HQ audit",()=>{assert.match(fillTimeAdmin,/HEADQUARTERS_ONLY/);assert.match(fillTimeAdmin,/\["BUY","SELL"\]\.includes\(order\.side\)/);assert.doesNotMatch(fillTimeAdmin,/BUY_ORDERS_ONLY/);assert.match(fillTimeAdmin,/reason.length<10/);}],
 ["updated bank account is read from one profile and displayed masked to its owner",()=>{assert.match(adminMembersApi,/account_ciphertext=\$6/);assert.match(memberAssetsApi,/account_ciphertext,account_holder/);assert.match(memberAssetsApi,/unseal\(profile\.account_ciphertext\)/);assert.match(memberAssetsApi,/accountMasked:maskedAccount/);assert.match(memberAssetsApi,/currentUser\(\)/);assert.match(memberMypage,/<dt>계좌번호<\/dt><dd>\{data.account.accountMasked/);assert.doesNotMatch(memberAssetsApi,/account:unseal\(/);}],
 ["member mypage hides bank verification status without removing account data",()=>{assert.doesNotMatch(memberMypage,/<dt>계좌 인증<\/dt>/);assert.match(memberMypage,/<h3>등록 계좌<\/h3>/);assert.match(memberMypage,/data.account.bank/);assert.match(memberMypage,/data.account.accountHolder/);}],
 ["domestic stock chart preserves chart identity across parent renders and sorts live candles",()=>{assert.match(memberPage,/const item=useMemo\(/);assert.match(memberPage,/\[market,selected,baseItem,verifiedQuote\?\.symbol,verifiedQuote\?\.price/);assert.match(memberPage,/const byTime=new Map/);assert.match(memberPage,/byTime\.set\(String\(d\.time\),d\)/);assert.match(memberPage,/\[\.\.\.byTime\.values\(\)\]\.sort/);assert.match(memberPage,/if\(!data\.length\)return/);assert.match(memberPage,/setNaverData\(null\);const ctl=new AbortController\(\)/);}],
 ["member history renders one fill time while internal audit retains original",()=>{assert.doesNotMatch(fillTimeTrades,/AS original_created_at|AS corrected_at/);assert.match(fillTimeTrades,/COALESCE\(t.corrected_at,o.created_at\) AS created_at/);assert.doesNotMatch(memberMypage,/original_created_at|corrected_at|실제 체결 처리시각/);assert.doesNotMatch(fillTimeTrades,/correction_reason/);assert.doesNotMatch(memberPage,/관리자 표시시각 정정|원본 체결시각:/);assert.match(memberPage,/new Date\(o\.created_at\)\.toLocaleString\("ko-KR"\)/);}],
 ["admin fill-time UI exposes reason and original value",()=>{assert.match(fillTimeUi,/원본 체결시각/);assert.match(fillTimeUi,/정정 사유/);assert.match(fillTimeUi,/매수·매도 체결내역/);assert.match(fillTimeUi,/editing\.side==="BUY"\?"매수":"매도"/);}],
 ["social link preview shows META5FT not Samsung",()=>{assert.match(metaLayout,/images:\[\{url:"\/opengraph-image\?v=logo-20261224"/);assert.match(metaPreview,/meta5ft-logo\.svg/);assert.match(metaPreview,/data:image/);assert.match(metaLayout,/metadataBase: new URL\("https:\/\/hfm-cfd\.co\.kr"\)/);assert.match(metaPreview,/META5FT/);assert.doesNotMatch(metaPreview,/SAMSUNG|hfmtrade/);}],
 ["admin bulk stock execution accepts KRX alphanumeric codes and numeric quantities",()=>{assert.ok(adminStockExecutionUi.includes(String.raw`/^[A-Z0-9]{6}$/`));assert.ok(adminStockExecutionUi.includes(String.raw`/^[1-9]\d*$/`));assert.ok(adminStockExecutionUi.includes(String.raw`replace(/\D/g`));assert.ok(!adminStockExecutionUi.includes(String.raw`\\d`));assert.ok(!adminStockExecutionUi.includes(String.raw`\\D`));}],
 ["stock bulk budgets are enforced at live execution price",()=>{assert.match(stockOrders,/PRICE_MOVED_EXCEEDS_BUDGET/);assert.match(stockOrders,/maxGrossKrw/);assert.match(adminStockExecutionUi,/maxGrossKrw/);assert.match(adminStockExecutionApi,/executeStockOrder/);assert.match(partnerStockExecutionApi,/executeStockOrder/);}],
 ["stock code remains valid after selecting members and switching symbol",()=>{assert.match(adminStockExecutionUi,/normalizeStockCode/);assert.match(adminStockExecutionUi,/validStockCode\(normalizedCode\)/);assert.doesNotMatch(adminStockExecutionUi,/setSymbol\([^\n]+clearSelection\(\)/);assert.match(adminStockExecutionUi,/holding:null/);assert.match(adminStockExecutionUi,/선택 종목:/);assert.match(adminStockExecutionUi,/종목명 · 종목코드 검색/);assert.match(adminStockExecutionUi,/setSymbolMatches/);}],
 ["member logs require HQ role and keep user data scoped",()=>{assert.ok(adminMemberLogsApi.includes("HEADQUARTERS_ONLY"));assert.ok(adminMemberLogsApi.includes("getMemberLogs"));assert.ok(memberLogsQuery.includes("WHERE user_id=$1"));assert.ok(memberLogsQuery.includes("realized_pnl_krw"));assert.ok(memberLogsQuery.includes("netPnl"));assert.ok(memberLogsQuery.includes("km_admin_member_audit"));}],
 ["member login and activity are recorded without blocking login",()=>{assert.ok(loginActivityRoute.includes("recordMemberLogin"));assert.ok(loginActivityRoute.includes("MEMBER_LOGIN_LOG_FAILED"));assert.ok(activitySchema.includes("last_login_at"));assert.ok(activitySchema.includes("last_seen_at"));assert.ok(activityApi.includes("currentUser()"));assert.ok(activityTracker.includes("visibilitychange"));}],
 ["member log navigation leaves existing member controls intact",()=>{assert.ok(adminMemberShell.includes("/admin/member-logs"));assert.ok(adminMemberLogsUi.includes("회원 통합 활동·거래 로그"));assert.ok(adminMemberLogsUi.includes("실현 순손익"));}],
 ["stock admin and partner accept valid ISO display times",()=>{
  const iso=new Date("2026-12-08T03:10:51.000Z").toISOString();
  for(const src of [adminStockExecutionApi,partnerStockExecutionApi]){
    assert.ok(src.includes(String.raw`/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/`));
    assert.ok(!src.includes(String.raw`/^\\d{4}`));
    assert.ok(src.includes("INVALID_MANUAL_FILL_TIME"));
  }
  assert.equal(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(iso),true);
 }],
 ["trade card uses META5FT branding",()=>{assert.ok(share.includes("assets/brand/meta5ft-logo.svg"));assert.doesNotMatch(share,/hfm-korea-original-logo/);}],
 ["GOLD entry quote is truly live and carries provider timestamp",()=>{
  const verify=source("src/lib/cfd-correction-verify.ts"),worker=source("src/app/api/internal/cfd-settle/route.ts");
  assert.ok(metalFeed.includes('data("quote",{symbol:tv,timezone:"UTC"})'));
  assert.ok(metalFeed.includes('d?.last_update_at'));
  assert.ok(metalFeed.includes('GOLD_QUOTE_CANDLE_MISMATCH'));
  assert.ok(metalFeed.includes('TWELVE_DATA_LIVE_QUOTE_CANDLE_VERIFIED'));
  assert.ok(metalFeed.includes('STALE_GOLD_LIVE_QUOTE'));
  assert.ok(metalFeed.includes('TWELVE_DATA_LIVE_QUOTE'));
  assert.ok(metalFeed.includes('SETTLEMENT_CANDLE_PRECEDES_ENTRY'));
  assert.ok(metalFeed.includes('SETTLEMENT_CANDLE_PENDING'));
  assert.ok(metalFeed.includes('targetClose<=entryAt'));
  assert.ok(metalFeed.includes('bars.find(x=>x.at===targetOpen)'));
  assert.ok(cfd.includes("Number(o.entry_at)"));
  assert.ok(verify.includes("order.created_at"));
  assert.ok(worker.includes("status,created_at,expires_at"));
 }]

];
for(const [name,test] of checks){try{test();console.log("PASS",name)}catch(error){console.error("FAIL",name);throw error}}
console.log(`META5FT regression checks: ${checks.length} passed`);
