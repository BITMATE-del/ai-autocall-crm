"use client";
import {useCallback,useEffect,useState} from "react";
type Application={user_id:string;username:string;legal_name:string|null;status:string;created_at:string;decided_at:string|null;organization_name:string|null;decided_by_username:string|null;decision_note:string|null};
type ApplicationDetail={user_id:string;username:string;status:string;created_at:string;legal_name:string;birth_date:string;phone:string;referral:string|null;bank:string;account:string;securitiesAccount:string|null;securitiesBroker:string|null;account_holder:string;bank_verified:boolean;unavailableFields?:string[];organization_name:string|null;agent_username:string|null;sub_hq_name:string|null};
const date=(s:string|null)=>s?new Date(s).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"}):"—";
const labels:Record<string,string>={PENDING:"승인 대기",APPROVED:"승인 완료",REJECTED:"가입 거절"};
export default function SignupApprovals({scope}:{scope:"admin"|"partner"}){
 const api="/api/"+scope+"/signup-approvals";
 const [rows,setRows]=useState<Application[]>([]),[status,setStatus]=useState("PENDING"),[q,setQ]=useState(""),[note,setNote]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);const [detail,setDetail]=useState<ApplicationDetail|null>(null),[detailLoading,setDetailLoading]=useState(false),[detailUserId,setDetailUserId]=useState<string|null>(null);
 const reload=useCallback(async(statusValue:string,query:string)=>{
  setLoading(true);
  try{const r=await fetch(api+"?status="+encodeURIComponent(statusValue)+"&q="+encodeURIComponent(query),{cache:"no-store"});const body=await r.json();if(!r.ok)throw Error(body.error||"목록을 불러오지 못했습니다.");setRows(body.requests||[]);setError("")}
  catch(e){setError(e instanceof Error?e.message:"목록 조회 오류")}
  finally{setLoading(false)}
 },[api]);
 useEffect(()=>{void reload(status,q)},[reload,status]);
 async function inspect(userId:string){
  setDetail(null);setDetailUserId(userId);setDetailLoading(true);setError("");
  try{
   const r=await fetch(api+"?userId="+encodeURIComponent(userId),{cache:"no-store"});
   const body=await r.json();
   if(!r.ok)throw Error(body.error||"가입 신청서 조회에 실패했습니다.");
   setDetail(body.application||null);
  }catch(e){setError(e instanceof Error?e.message:"가입 신청서 조회 실패");setDetailUserId(null)}
  finally{setDetailLoading(false)}
 }
 async function decide(userId:string,username:string,decision:"APPROVED"|"REJECTED"){
  if(busy)return;
  if(decision==="REJECTED"&&note.trim().length<5){setError("거절 시 사유를 5자 이상 입력해 주세요.");return}
  if(!confirm(username+" 회원의 가입을 "+(decision==="APPROVED"?"승인":"거절")+"하시겠습니까?"))return;
  setBusy(true);setError("");setNotice("");
  try{const r=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({userId,decision,note:note.trim()})});const body=await r.json();if(!r.ok)throw Error(body.error||"승인 처리 실패");setNotice(username+" 회원의 가입 신청을 "+(decision==="APPROVED"?"승인":"거절")+"했습니다.");setNote("");setDetail(null);setDetailUserId(null);await reload(status,q)}
  catch(e){setError(e instanceof Error?e.message:"승인 처리 실패")}
  finally{setBusy(false)}
 }
 const cardStyle={background:"#fff",padding:18,borderRadius:12,border:"1px solid #e2e8f0"};
 return <div style={{display:"grid",gap:16}}>
  <div className={scope==="admin"?"am-heading":"hpPageHeading"}><div><h1>회원가입 승인 관리</h1><p>{scope==="admin"?"전체 회원가입 신청을 승인하거나 거절합니다.":"본인 조직에 귀속된 회원가입 신청만 승인하거나 거절할 수 있습니다."}</p></div></div>
  {error&&<div role="alert" style={{color:"#b4233e",padding:12,background:"#fff1f2",borderRadius:8}}>{error}</div>}
  {notice&&<div role="status" style={{color:"#166534",padding:12,background:"#f0fdf4",borderRadius:8}}>{notice}</div>}
  <section style={cardStyle}><div style={{display:"flex",flexWrap:"wrap",gap:10,alignItems:"center"}}>
   <select aria-label="승인 상태" value={status} onChange={e=>setStatus(e.target.value)} style={{padding:11,border:"1px solid #cbd5e1",borderRadius:7}}><option value="PENDING">승인 대기</option><option value="APPROVED">승인 완료</option><option value="REJECTED">가입 거절</option><option value="ALL">전체</option></select>
   <input placeholder="회원 아이디 또는 이름" value={q} onChange={e=>setQ(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")void reload(status,q)}} style={{padding:11,border:"1px solid #cbd5e1",borderRadius:7,flex:"1 1 180px",maxWidth:320}}/>
   <button type="button" onClick={()=>void reload(status,q)} disabled={loading} style={{padding:"11px 16px",border:0,borderRadius:7,background:"#3468ba",color:"#fff"}}>{loading?"조회 중":"조회"}</button>
  </div><p style={{fontSize:12,color:"#64748b",marginTop:12}}>회원의 신청서를 확인한 후 승인 또는 거절할 수 있습니다.</p></section>
  <section style={cardStyle}><h2 style={{fontSize:17,marginBottom:12}}>가입 신청 목록 <small style={{fontWeight:400,color:"#64748b"}}>{rows.length}명</small></h2>
   <div style={{overflowX:"auto"}}><table style={{width:"100%",minWidth:850,borderCollapse:"collapse",fontSize:13}}><thead><tr>{["아이디 / 이름","소속 조직","신청 일시","상태","처리 일시 / 담당자","가입 신청서"].map(t=><th key={t} style={{padding:"11px 8px",textAlign:"left",borderBottom:"1px solid #e2e8f0"}}>{t}</th>)}</tr></thead><tbody>{rows.map(row=><tr key={row.user_id} style={{borderBottom:"1px solid #e2e8f0"}}><td style={{padding:"12px 8px"}}><strong>{row.username}</strong><div style={{color:"#64748b"}}>{row.legal_name||"—"}</div></td><td>{row.organization_name||"본사 직속"}</td><td>{date(row.created_at)}</td><td>{labels[row.status]||row.status}</td><td>{row.decided_at?date(row.decided_at)+" / "+(row.decided_by_username||"—"):"—"}</td><td><div style={{display:"flex",flexWrap:"wrap",gap:7}}><button type="button" disabled={detailLoading} onClick={()=>void inspect(row.user_id)} style={{padding:"8px 13px",border:"1px solid #b5c8e4",background:"#fff",borderRadius:7,color:"#2559a6",fontWeight:700}}>신청서 확인</button>{row.status==="PENDING"&&<button type="button" disabled={busy} onClick={()=>void decide(row.user_id,row.username,"APPROVED")} style={{padding:"8px 13px",border:0,background:"#24794e",color:"#fff",borderRadius:7,fontWeight:700}}>가입 승인</button>}</div></td></tr>)}</tbody></table>{!rows.length&&!loading&&<p style={{padding:16,color:"#64748b"}}>해당 조건의 가입 신청이 없습니다.</p>}</div>
  </section>
  {detailUserId&&<section style={{...cardStyle,display:"grid",gap:16}} aria-label="회원가입 신청서 상세">
   <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
    <div><h2 style={{fontSize:19,margin:0}}>회원가입 신청서 상세</h2><small style={{color:"#64748b"}}>승인 담당자 전용 · 회원이 작성한 정보 확인</small></div>
    <button type="button" onClick={()=>{setDetail(null);setDetailUserId(null)}} style={{padding:"8px 12px",border:"1px solid #cbd5e1",borderRadius:8,background:"white"}}>닫기</button>
   </div>
   {detailLoading?<p>신청 정보를 불러오는 중입니다.</p>:detail&&<>{!!detail.unavailableFields?.length&&<div role="alert" style={{padding:12,background:"#fff6ee",color:"#9a4d0b",border:"1px solid #e9c9aa",borderRadius:8}}>암호화된 일부 과거 정보({detail.unavailableFields.join(", ")})를 확인할 수 없습니다. 실명·계좌정보를 확인한 뒤 승인 여부를 결정해 주세요.</div>}<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))",columnGap:20,rowGap:15}}>
    {([
      ["아이디",detail.username],["이름 (실명)",detail.legal_name],["생년월일",detail.birth_date?String(detail.birth_date).slice(0,10):null],
      ["전화번호",detail.phone],
      ["증권은행 (증권사)",detail.securitiesBroker||"미입력"],["증권계좌번호",detail.securitiesAccount||"미입력"],
      ["소속 조직",detail.organization_name||"본사 직속"],["담당 영업자",detail.agent_username||"없음"],["부본사",detail.sub_hq_name||"없음"],
      ["가입 신청 일시",date(detail.created_at)],["신청 상태",labels[detail.status]||detail.status]
    ] as [string,string|null][]).map(([label,value])=><div key={label} style={{minWidth:0,borderBottom:"1px solid #edf1f6",paddingBottom:10}}>
       <div style={{fontSize:12,color:"#64748b",marginBottom:6}}>{label}</div><div style={{fontSize:14,fontWeight:650,wordBreak:"break-word"}}>{value||"—"}</div>
    </div>)}
   </div>
   <p style={{fontSize:12,color:"#64748b",lineHeight:1.7}}>비밀번호는 확인할 수 없습니다. 계좌 명의는 가입자가 입력한 정보이며 별도의 실명 인증 결과와 다를 수 있습니다. 개인 정보는 승인 검토 목적으로만 사용해 주세요.</p>
   {detail.status==="PENDING"&&<div style={{display:"grid",gap:10,paddingTop:12,borderTop:"1px solid #e2e8f0"}}>
    <label style={{fontSize:13,color:"#475569"}}>검토 내용 또는 거절 사유 (거절 시 5자 이상 필수)
     <input placeholder="검토 내용 / 거절 사유" value={note} maxLength={300} onChange={e=>setNote(e.target.value)} style={{display:"block",width:"100%",padding:11,border:"1px solid #cbd5e1",borderRadius:7,marginTop:6}}/>
    </label>
    <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
     <button type="button" disabled={busy} onClick={()=>void decide(detail.user_id,detail.username,"APPROVED")} style={{border:0,background:"#166534",color:"white",borderRadius:7,padding:"11px 18px",fontWeight:700}}>가입 승인</button>
     <button type="button" disabled={busy} onClick={()=>void decide(detail.user_id,detail.username,"REJECTED")} style={{border:"1px solid #e4adb5",background:"#fff",color:"#a31f36",borderRadius:7,padding:"11px 18px",fontWeight:700}}>가입 거절</button>
    </div>
   </div>}
   </>}
  </section>}
 </div>
}
