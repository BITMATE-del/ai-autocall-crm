"use client";
import {useEffect,useState} from "react";
type Org={id:string;name:string;type:string;user_id:string};
type Code={id:string;code:string;status:string;username:string;organization_id:string;agent_id:string};
const HQ="HQ";
export default function ReferralManagement(){
 const [agents,setAgents]=useState<Org[]>([]),[codes,setCodes]=useState<Code[]>([]),[selected,setSelected]=useState(HQ);
 const [customCode,setCustomCode]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 async function load(){
  try{
   const [o,c]=await Promise.all([fetch("/api/admin/organizations",{cache:"no-store"}),fetch("/api/admin/referrals",{cache:"no-store"})]);
   if(!o.ok||!c.ok)throw Error("목록 조회 실패");
   setAgents(((await o.json()).organizations||[]).filter((x:Org)=>x.type==="AGENT"));
   setCodes((await c.json()).codes||[]);setError("");
  }catch(e){setError(e instanceof Error?e.message:"목록 조회 실패")}
 }
 useEffect(()=>{void load()},[]);
 async function issue(){
  const isHQ=selected===HQ,org=agents.find(a=>a.id===selected);
  if((!isHQ&&!org)||busy)return;
  const code=customCode.trim().toUpperCase();
  if(code&&!/^[A-Z0-9_-]{4,24}$/.test(code)){setError("추천코드는 영문·숫자·밑줄·하이픈으로 4~24자 입력해 주세요.");return}
  const name=isHQ?"본사 직속":org!.name;
  if(!window.confirm(name+" 신규 추천코드"+(code?" "+code:" (자동 생성)")+"를 발급하시겠습니까?"))return;
  setBusy(true);setError("");setNotice("");
  try{
   const body=isHQ?{target:"HQ",code}:{agentId:org!.user_id,organizationId:org!.id,code};
   const r=await fetch("/api/admin/referrals",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
   const j=await r.json();
   if(!r.ok)throw Error(({FORBIDDEN:"본사 관리자 권한을 확인해 주세요.",INVALID_TARGET_AGENT:"선택한 영업자가 비활성 상태이거나 소속 정보가 일치하지 않습니다.",HQ_ORGANIZATION_UNAVAILABLE:"본사 조직 정보를 확인할 수 없습니다.",CODE_ALREADY_EXISTS:"이미 사용 중인 추천코드입니다. 다른 코드를 입력해 주세요.",INVALID_REFERRAL_CODE:"추천코드는 영문·숫자·밑줄·하이픈 4~24자여야 합니다.",ORG_DB_UNAVAILABLE:"조직 DB 연결 상태를 확인해 주세요.",ISSUE_FAILED:"추천코드 발급 중 서버 오류가 발생했습니다."} as Record<string,string>)[j.error]||j.error||"추천코드 발급 실패");
   setNotice(name+" 추천코드 발급 완료: "+j.code);setCustomCode("");
   await load();
  }catch(e){setError(e instanceof Error?e.message:"추천코드 발급 실패")}finally{setBusy(false)}
 }
 const copy=(text:string)=>{void navigator.clipboard.writeText(text).then(()=>setNotice("복사 완료")).catch(()=>setError("복사하지 못했습니다."))};
 return <>
  <div className="am-heading"><div><h1>추천코드 관리</h1><p>본사 직속 및 영업자별 가입 코드를 발급하고 관리합니다.</p></div></div>
  {error&&<div className="am-error" role="alert">{error}</div>}
  {notice&&<div role="status" className="am-notice">{notice}</div>}
  <section className="am-panel"><h2>신규 추천코드 발급</h2>
   <label style={{display:"inline-flex",gap:10,alignItems:"center",flexWrap:"wrap"}}>
    <span>귀속 대상</span>
    <select value={selected} onChange={e=>setSelected(e.target.value)}>
     <option value={HQ}>본사 직속 회원</option>
     {agents.map(a=><option key={a.id} value={a.id}>{a.name} (영업자)</option>)}
    </select>
   </label>
   <label style={{display:"flex",gap:8,alignItems:"center",margin:"14px 0 8px",flexWrap:"wrap"}}><span>추천코드 직접 입력</span><input aria-label="추천코드 직접 입력" value={customCode} onChange={e=>setCustomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g,"").slice(0,24))} placeholder="비워두면 자동 생성" maxLength={24} autoCapitalize="characters" spellCheck={false} style={{border:"1px solid #d5deeb",borderRadius:8,padding:"10px 12px",minWidth:210}}/></label>
   <p style={{fontSize:12,color:"#708098",margin:"0 0 12px"}}>영문·숫자·밑줄(_)·하이픈(-) 4~24자, 중복 불가. 입력하지 않으면 랜덤으로 발급됩니다.</p>
   <button type="button" className="am-primary" disabled={busy||(!selected)} onClick={()=>void issue()}>{busy?"발급 중":"추천코드 발급"}</button>
   <p style={{fontSize:12,color:"#708098",marginTop:12}}>본사 코드로 가입하면 본사 직속으로 등록됩니다. 기존 영업자 추천코드는 변경되지 않습니다.</p>
  </section>
  <section className="am-panel"><h2>발급된 코드</h2>
   {codes.map(c=><div key={c.id} style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap",padding:"12px 0",borderBottom:"1px solid #edf1f6"}}>
    <strong>{c.code}</strong><span>{c.organization_id==="00000000-0000-4000-8000-000000000001"?"본사 직속":c.username}</span><span>{c.status==="ACTIVE"?"사용 중":"사용 중지"}</span>
    <button type="button" onClick={()=>copy(c.code)}>코드 복사</button>
    <button type="button" onClick={()=>copy("https://hfm-cfd.co.kr/auth?ref="+encodeURIComponent(c.code))}>가입 링크 복사</button>
   </div>)}
   {codes.length===0&&<p>발급 내역 없음</p>}
  </section>
 </>;
}