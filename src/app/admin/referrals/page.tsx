"use client";import {useEffect,useState} from "react";type Org={id:string;name:string;type:string;user_id:string};type Code={id:string;code:string;status:string;username:string};export default function ReferralManagement(){const [agents,setAgents]=useState<Org[]>([]),[codes,setCodes]=useState<Code[]>([]),[selected,setSelected]=useState(""),[error,setError]=useState("");async function load(){try{const [o,c]=await Promise.all([fetch("/api/admin/organizations"),fetch("/api/admin/referrals")]);if(!o.ok||!c.ok)throw Error("목록 조회 실패");setAgents(((await o.json()).organizations||[]).filter((x:Org)=>x.type==="AGENT"));setCodes((await c.json()).codes||[]);setError("")}catch(e){setError(e instanceof Error?e.message:"목록 조회 실패")}}useEffect(()=>{void load()},[]);async function issue(){
 const org=agents.find(a=>a.id===selected);if(!org||busy)return;
 if(!window.confirm(org.name+" 영업자에게 신규 추천코드를 발급하시겠습니까?"))return;
 setBusy(true);setError("");setNotice("");
 try{
  const r=await fetch("/api/admin/referrals",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({agentId:org.user_id,organizationId:org.id}),signal:AbortSignal.timeout(15000)});
  const j=await r.json();
  if(!r.ok)throw Error(({FORBIDDEN:"본사 관리자 계정 권한을 확인해 주세요.",INVALID_TARGET_AGENT:"선택한 영업자가 비활성 상태이거나 조직 소속 정보가 일치하지 않습니다.",ORG_DB_UNAVAILABLE:"조직 DB 연결 상태를 확인해 주세요.",ISSUE_FAILED:"추천코드 발급 중 서버 오류가 발생했습니다."} as Record<string,string>)[j.error]||j.error||"코드 발급 실패");
  setNotice(org.name+" 추천코드 발급 완료: "+j.code);
  await load();
 }catch(e){setError(e instanceof Error?e.message:"코드 발급 실패")}finally{setBusy(false)}
}
return <><div className="am-heading"><div><h1>영업코드 관리</h1><p>본사에서 영업자별 가입 코드를 발급하고 조회합니다.</p></div></div>{error&&<div className="am-error" role="alert">{error}</div>}{notice&&<div role="status" className="am-notice">{notice}</div>}<section className="am-panel"><h2>코드 발급</h2><select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">영업자 선택</option>{agents.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select> <button className="am-primary" disabled={!selected||busy} onClick={issue}>{busy?"발급 중":"추천코드 발급"}</button></section><section className="am-panel"><h2>발급된 코드</h2>{codes.map(c=><p key={c.id}>{c.code} · {c.username} · {c.status}</p>)}{codes.length===0&&<p>발급 내역 없음</p>}</section></>}