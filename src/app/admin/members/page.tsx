"use client";
import {useEffect,useState} from "react";
import {RefreshCcw,Search,X,ShieldAlert,Wallet,UserRound} from "lucide-react";
type Member={id:string;username:string;legal_name:string|null;birth_date:string|null;phone:string|null;account:string|null;bank:string|null;account_holder:string|null;bank_verified:boolean;referral:string|null;created_at:string;signup_ip:string|null;recent_ip:string|null;last_seen_at:string|null;balance:number;frozen:boolean;stock_trading_blocked:boolean;cfd_trading_blocked:boolean;deposits_withdrawals_blocked:boolean;login_blocked:boolean};
type Mode="BALANCE"|"PROFILE"|"RESTRICTIONS";type Key="stock_trading_blocked"|"cfd_trading_blocked"|"deposits_withdrawals_blocked"|"login_blocked";const fields:[Key,string][]=[["stock_trading_blocked","국내주식 거래 정지"],["cfd_trading_blocked","CFD 거래 정지"],["deposits_withdrawals_blocked","입출금 정지"],["login_blocked","계정 로그인 정지"]];
export default function Members(){
const [restrictions,setRestrictions]=useState<Record<Key,boolean>>({stock_trading_blocked:false,cfd_trading_blocked:false,deposits_withdrawals_blocked:false,login_blocked:false});const [rows,setRows]=useState<Member[]>([]),[search,setSearch]=useState(""),[error,setError]=useState(""),[loading,setLoading]=useState(true),[chosen,setChosen]=useState<Member|null>(null),[mode,setMode]=useState<Mode>("BALANCE"),[busy,setBusy]=useState(false),[reason,setReason]=useState(""),[amount,setAmount]=useState(""),[direction,setDirection]=useState("ADD"),[name,setName]=useState(""),[bank,setBank]=useState(""),[holder,setHolder]=useState(""),[account,setAccount]=useState(""),[referral,setReferral]=useState("");
async function load(){setLoading(true);try{const r=await fetch("/api/admin/members",{cache:"no-store",signal:AbortSignal.timeout(9000)});if(!r.ok){setError(r.status===403?"관리자 권한이 없습니다.":"회원 목록을 불러오지 못했습니다.");return}setRows((await r.json()).members||[]);setError("")}catch{setError("회원 목록 조회가 지연되거나 실패했습니다.")}finally{setLoading(false)}}
useEffect(()=>{void load()},[]);
function choose(m:Member){setChosen(m);setRestrictions(Object.fromEntries(fields.map(([k])=>[k,!!m[k]])) as Record<Key,boolean>);setMode("BALANCE");setTemporaryPassword("");setNewMemberPassword("");setShowNewMemberPassword(false);setReason("");setAmount("");setDirection("ADD");setName(m.legal_name||"");setBank(m.bank||"");setHolder(m.account_holder||"");setAccount(m.account||"");setReferral(m.referral||"");setError("")}
async function apply(){if(!chosen||busy)return;const amt=Number(amount);if(reason.trim().length<5){setError("변경 사유를 5자 이상 입력해주세요.");return}if(mode==="BALANCE"&&(!Number.isSafeInteger(amt)||amt<1||amt>100000000)){setError("조정 금액을 정확하게 입력해주세요.");return}if(mode==="PROFILE"&&!/^\d{8,20}$/.test(account.replace(/[\s-]/g,""))){setError("계좌번호는 숫자 8~20자리로 입력해주세요.");return}const msg=mode==="BALANCE"?"잔액을 "+(direction==="ADD"?"증가":"차감")+"하시겠습니까?":mode==="RESTRICTIONS"?"선택한 이용 제한 설정을 저장하시겠습니까?":"회원정보를 변경하시겠습니까? 계좌 확인 상태는 미확인으로 초기화됩니다.";if(mode!=="RESTRICTIONS"&&!window.confirm(chosen.username+" · "+msg))return;
const payload:Record<string,unknown>={id:chosen.id,action:mode,reason:reason.trim()};if(mode==="BALANCE")payload.amount=direction==="ADD"?amt:-amt;else if(mode==="RESTRICTIONS")payload.restrictions=restrictions;else Object.assign(payload,{name,bank,account,holder,referral});
setBusy(true);try{const r=await fetch("/api/admin/members",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),signal:AbortSignal.timeout(12000)});const j=await r.json();if(!r.ok)throw Error(j.error||"변경 실패");setChosen(null);setReason("");await load()}catch(e){setError(e instanceof Error?e.message:"변경 실패")}finally{setBusy(false)}}
const [temporaryPassword,setTemporaryPassword]=useState("");
const [newMemberPassword,setNewMemberPassword]=useState(""),[showNewMemberPassword,setShowNewMemberPassword]=useState(false);
async function resetPassword(custom=false){
 if(!chosen||busy)return;
 const next=custom?newMemberPassword:"";
 if(custom&&(next.length<10||next.length>128||!/[A-Za-z]/.test(next)||!/[0-9]/.test(next))){setError("새 비밀번호는 영문·숫자를 포함하여 10~128자로 입력해 주세요.");return}
 if(!window.confirm(chosen.username+" 회원의 비밀번호를 "+(custom?"입력한 비밀번호로 변경":"새 임시 비밀번호로 초기화")+"하시겠습니까? 기존 비밀번호는 즉시 사용할 수 없게 됩니다."))return;
 setBusy(true);setError("");setTemporaryPassword("");
 try{
  const r=await fetch("/api/admin/members/reset-password",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:chosen.id,...(custom?{newPassword:next}:{})}),signal:AbortSignal.timeout(15000)});
  const j=await r.json();if(!r.ok)throw Error(j.error==="STAFF_TARGET_DENIED"?"비밀번호 초기화 대상의 권한을 확인해 주세요.":j.error==="ADMIN_TARGET_DENIED"?"본사 관리자 계정은 별도 관리자 복구 기능에서 변경해 주세요.":j.error||"비밀번호 초기화 실패");
  setTemporaryPassword(j.temporaryPassword);setNewMemberPassword("");setShowNewMemberPassword(false);
 }catch(e){setError(e instanceof Error?e.message:"비밀번호 초기화 실패")}finally{setBusy(false)}
}
const hasUnsavedEdits=!!chosen&&(
 name!==(chosen.legal_name||"")||
 bank!==(chosen.bank||"")||
 holder!==(chosen.account_holder||"")||
 account!==(chosen.account||"")||
 referral!==(chosen.referral||"")||
 reason.trim().length>0||
 amount.trim().length>0||
 newMemberPassword.length>0||
 direction!=="ADD"||
 fields.some(([k])=>restrictions[k]!==!!chosen[k])
);
function closeEditor(){
 if(busy)return;
 if(hasUnsavedEdits&&!window.confirm("저장하지 않은 변경 내용이 있습니다. 수정창을 닫으시겠습니까?"))return;
 setChosen(null);setError("");setTemporaryPassword("");
}
useEffect(()=>{
 if(!chosen)return;
 const beforeUnload=(event:BeforeUnloadEvent)=>{
  if(!hasUnsavedEdits)return;
  event.preventDefault();event.returnValue="";
 };
 window.addEventListener("beforeunload",beforeUnload);
 return()=>window.removeEventListener("beforeunload",beforeUnload);
},[chosen,hasUnsavedEdits]);
const filtered=rows.filter(x=>[x.username,x.legal_name,x.referral].some(v=>String(v||"").toLowerCase().includes(search.toLowerCase())));
return <><div className="am-heading"><div><h1>회원 관리</h1><p>회원 선택 후 잔액 조정, 정보 수정, 이용 제한을 개별 설정할 수 있습니다. 모든 변경은 감사기록에 남습니다.</p></div><button className="am-refresh" onClick={load}><RefreshCcw size={14}/> 새로고침</button></div>{error&&<div className="am-error" role="alert">{error}</div>}
<section className="am-panel" style={{padding:17}}><div style={{display:"flex",gap:12,justifyContent:"space-between",alignItems:"center",flexWrap:"wrap"}}><span>검색 결과 <strong>{filtered.length}</strong>명 · 최근 300명 기준</span><label><Search size={16} style={{verticalAlign:"middle",marginRight:8,color:"#8593a8"}}/><input className="am-search" placeholder="아이디 · 이름 · 추천인 검색" value={search} onChange={e=>setSearch(e.target.value)}/></label></div></section>
<div className="am-table-wrap"><table className="am-table"><thead><tr>{["회원 아이디","이름","원화 잔고","계좌 확인","국내주식","CFD","입출금","로그인","회원 상태","가입일","관리"].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{filtered.map(x=><tr key={x.id}><td><strong>{x.username}</strong></td><td>{x.legal_name||"—"}</td><td>₩{Number(x.balance).toLocaleString("ko-KR")}</td><td><span className={"am-pill "+(x.bank_verified?"approved":"pending")}>{x.bank_verified?"확인 완료":"미확인"}</span></td>{fields.map(([k])=><td key={k}><span className={"am-pill "+(x[k]?"rejected":"approved")}>{x[k]?"정지":"정상"}</span></td>)}<td><span className={"am-pill "+(fields.every(([k])=>x[k])?"rejected":fields.some(([k])=>x[k])?"pending":"approved")}>{fields.every(([k])=>x[k])?"전체 이용 제한":fields.some(([k])=>x[k])?"일부 기능 제한":"정상 이용 중"}</span></td><td>{new Date(x.created_at).toLocaleDateString("ko-KR")}</td><td><div style={{display:"flex",gap:6,flexWrap:"wrap"}}><button className="am-secondary" onClick={()=>choose(x)}>상세 관리</button><a className="am-secondary" href={"/admin/member-logs?memberId="+x.id} style={{display:"inline-flex",alignItems:"center",textDecoration:"none"}}>활동·거래 로그</a></div></td></tr>)}</tbody></table>{!filtered.length&&<div className="am-empty">{loading?"회원 목록을 불러오는 중입니다.":"표시할 회원이 없습니다."}</div>}</div>
{chosen&&<div style={{position:"fixed",inset:0,zIndex:60,background:"#14233f85",display:"flex",justifyContent:"flex-end"}}><section onClick={e=>e.stopPropagation()} style={{background:"#fff",height:"100%",width:"min(100%,530px)",padding:28,overflowY:"auto",boxShadow:"-6px 0 40px #101c3730"}}><div style={{display:"flex",alignItems:"center",justifyContent:"space-between"}}><div><div style={{fontSize:12,color:"#8190a5"}}>회원 상세 관리</div><h2 style={{margin:"6px 0 0"}}>{chosen.username} <span style={{fontSize:14,fontWeight:500,color:"#8492a5"}}>{chosen.legal_name}</span></h2></div><button type="button" className="am-secondary" onClick={closeEditor} disabled={busy} aria-label="닫기"><X size={18}/></button></div><section style={{background:"#f8faff",border:"1px solid #e3e9f3",borderRadius:10,padding:15,marginTop:18}}><h3 style={{fontSize:15,margin:"0 0 12px"}}>회원가입 정보</h3><div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:13}}>{[["아이디",chosen.username],["실명",chosen.legal_name],["생년월일",chosen.birth_date?.slice(0,10)],["전화번호",chosen.phone],["추천인",chosen.referral],["은행",chosen.bank],["계좌번호",chosen.account],["예금주",chosen.account_holder],["계좌 확인",chosen.bank_verified?"확인 완료":"미확인"],["가입일",chosen.created_at?new Date(chosen.created_at).toLocaleString("ko-KR"):"—"],["신청 IP",chosen.signup_ip||"기록 없음"],["최근 접속 IP",chosen.recent_ip||"기록 없음"],["최근 접속 일시",chosen.last_seen_at?new Date(chosen.last_seen_at).toLocaleString("ko-KR"):"기록 없음"]].map(([label,value])=><div key={label||""}><small style={{color:"#74849c"}}>{label}</small><div style={{fontSize:13,fontWeight:650,marginTop:4,overflowWrap:"anywhere"}}>{value||"—"}</div></div>)}</div><div style={{display:"flex",gap:8,marginTop:13,flexWrap:"wrap"}}>{chosen.recent_ip&&<a className="am-secondary" href={"/admin/ip-blocks?ip="+encodeURIComponent(chosen.recent_ip)} style={{textDecoration:"none"}}>최근 접속 IP 차단 관리</a>}{chosen.signup_ip&&chosen.signup_ip!==chosen.recent_ip&&<a className="am-secondary" href={"/admin/ip-blocks?ip="+encodeURIComponent(chosen.signup_ip)} style={{textDecoration:"none"}}>신청 IP 차단 관리</a>}</div></section><div style={{background:"#f6f8fd",borderRadius:10,padding:17,margin:"22px 0",display:"flex",justifyContent:"space-between"}}><span>원화 잔고</span><strong>₩{chosen.balance.toLocaleString("ko-KR")}</strong></div><div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:20}}>{([["BALANCE","잔액 조정",Wallet],["PROFILE","정보 수정",UserRound],["RESTRICTIONS","이용 제한 설정",ShieldAlert]] as const).map(([m,label,Icon])=><button key={m} className={mode===m?"am-primary":"am-secondary"} onClick={()=>{setMode(m);setError("")}} style={{display:"flex",gap:7,alignItems:"center"}}><Icon size={15}/>{label}</button>)}</div>
<section style={{marginBottom:17,padding:14,border:"1px solid #dbe5f1",borderRadius:10,background:"#f8faff"}}>
 <strong style={{display:"block",fontSize:14,marginBottom:7}}>비밀번호 변경 · 관리자 직접 지정</strong>
 <p style={{fontSize:12,color:"#607188",lineHeight:1.7,marginBottom:10}}>현재 비밀번호는 암호화되어 확인할 수 없습니다. 대신 새 비밀번호를 입력하고 눈 모양 버튼으로 확인한 후 저장할 수 있습니다.</p>
 <label className="am-detail-label">새 비밀번호 (영문 + 숫자, 10~128자)
 <div style={{display:"flex",gap:8,marginTop:6}}>
 <input className="am-detail-input" style={{margin:0,flex:1,minWidth:0}} type={showNewMemberPassword?"text":"password"} autoComplete="new-password" value={newMemberPassword} maxLength={128} onChange={e=>setNewMemberPassword(e.target.value)} placeholder="새 비밀번호 입력"/>
 <button type="button" className="am-secondary" aria-label={showNewMemberPassword?"비밀번호 숨기기":"비밀번호 보기"} onClick={()=>setShowNewMemberPassword(s=>!s)}>{showNewMemberPassword?"숨기기":"보기"}</button>
 </div></label>
 <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:12}}>
 <button type="button" className="am-primary" disabled={busy||!newMemberPassword} onClick={()=>void resetPassword(true)}>입력한 비밀번호로 변경</button>
 <button type="button" className="am-secondary" disabled={busy} onClick={()=>void resetPassword(false)}>자동 임시 비밀번호 발급</button>
 </div>
 </section>{temporaryPassword&&<div style={{marginBottom:16,padding:13,background:"#fff5f5",border:"1px solid #f1cccc",borderRadius:8}}><strong>회원 로그인 임시 비밀번호 (한 번만 표시)</strong><div style={{fontSize:13,marginTop:8}}>아이디: <strong>{chosen.username}</strong></div><code style={{display:"block",fontSize:15,overflowWrap:"anywhere",margin:"8px 0"}}>{temporaryPassword}</code><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button type="button" className="am-secondary" onClick={()=>navigator.clipboard.writeText(temporaryPassword)}>비밀번호 복사</button><button type="button" className="am-primary" onClick={()=>navigator.clipboard.writeText("아이디: "+chosen.username+"\n임시 비밀번호: "+temporaryPassword+"\n로그인: https://meta5ft.com/auth\n로그인 후 비밀번호를 변경해 주세요.")}>회원 전달용 안내 복사</button></div><p style={{fontSize:12,color:"#7f3941",marginTop:10}}>모든 회원에게 동일한 비밀번호를 사용하지 않습니다. 전달 후 회원이 비밀번호를 변경하도록 안내해 주세요.</p></div>}
{mode==="BALANCE"?<><label className="am-detail-label">처리 유형</label><select className="am-detail-input" value={direction} onChange={e=>setDirection(e.target.value)}><option value="ADD">잔액 증가 (+)</option><option value="SUB">잔액 차감 (-)</option></select><label className="am-detail-label">조정 금액 (원)</label><input className="am-detail-input" type="number" min="1" max="100000000" step="1" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="예: 10000"/><p style={{fontSize:12,color:"#8793a7"}}>잔액 변경은 실제 이체를 실행하지 않습니다. 관리자 잔고와 원장만 변경됩니다.</p></>:mode==="PROFILE"?<>{([["회원 실명",name,setName],["은행명",bank,setBank],["계좌번호",account,setAccount],["예금주",holder,setHolder],["추천인",referral,setReferral]] as const).map(([label,value,setter])=><label key={label} className="am-detail-label">{label}<input className="am-detail-input" value={value} onChange={e=>setter(e.target.value)} maxLength={50}/></label>)}<p style={{fontSize:12,color:"#8793a7"}}>은행·계좌번호·예금주 등 계좌정보를 수정하면 계좌 확인 상태가 미확인으로 초기화됩니다.</p></>:<div className="am-notice"><strong>회원 이용 제한 설정</strong><p>원하는 기능만 선택하세요. 기존 거래 및 정산은 유지됩니다.</p>{fields.map(([k,label])=><label key={k} style={{display:"flex",alignItems:"center",gap:12,margin:"13px 0",cursor:"pointer"}}><input type="checkbox" checked={restrictions[k]} onChange={e=>setRestrictions(v=>({...v,[k]:e.target.checked}))}/>{label}</label>)}</div>}

 <label className="am-detail-label">변경 사유 (필수 · 5자 이상)</label><textarea className="am-detail-input" style={{minHeight:105,resize:"vertical"}} placeholder="변경 이유와 처리 근거를 기록하세요." maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/><button className="am-primary" style={{width:"100%",marginTop:16,padding:14}} disabled={busy} onClick={apply}>{busy?"처리 중":mode==="BALANCE"?"잔액 변경 확정":mode==="PROFILE"?"회원정보 수정":"선택한 설정 저장"}</button></section></div>}</>}
