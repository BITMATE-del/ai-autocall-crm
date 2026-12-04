"use client";
import {useCallback,useEffect,useState} from "react";
type Application={user_id:string;username:string;legal_name:string|null;status:string;created_at:string;decided_at:string|null;organization_name:string|null;decided_by_username:string|null;decision_note:string|null};
const date=(s:string|null)=>s?new Date(s).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"}):"—";
const labels:Record<string,string>={PENDING:"승인 대기",APPROVED:"승인 완료",REJECTED:"가입 거절"};
export default function SignupApprovals({scope}:{scope:"admin"|"partner"}){
 const api="/api/"+scope+"/signup-approvals";
 const [rows,setRows]=useState<Application[]>([]),[status,setStatus]=useState("PENDING"),[q,setQ]=useState(""),[note,setNote]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const reload=useCallback(async(statusValue:string,query:string)=>{
  setLoading(true);
  try{const r=await fetch(api+"?status="+encodeURIComponent(statusValue)+"&q="+encodeURIComponent(query),{cache:"no-store"});const body=await r.json();if(!r.ok)throw Error(body.error||"목록을 불러오지 못했습니다.");setRows(body.requests||[]);setError("")}
  catch(e){setError(e instanceof Error?e.message:"목록 조회 오류")}
  finally{setLoading(false)}
 },[api]);
 useEffect(()=>{void reload(status,q)},[reload,status]);
 async function decide(userId:string,username:string,decision:"APPROVED"|"REJECTED"){
  if(busy)return;
  if(decision==="REJECTED"&&note.trim().length<5){setError("거절 시 사유를 5자 이상 입력해 주세요.");return}
  if(!confirm(username+" 회원의 가입을 "+(decision==="APPROVED"?"승인":"거절")+"하시겠습니까?"))return;
  setBusy(true);setError("");setNotice("");
  try{const r=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({userId,decision,note:note.trim()})});const body=await r.json();if(!r.ok)throw Error(body.error||"승인 처리 실패");setNotice(username+" 회원의 가입 신청을 "+(decision==="APPROVED"?"승인":"거절")+"했습니다.");setNote("");await reload(status,q)}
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
  </div><label style={{fontSize:13,display:"block",marginTop:14,color:"#475569"}}>승인·거절 사유 (거절 시 필수)<input placeholder="검토 내용 또는 거절 사유" value={note} maxLength={300} onChange={e=>setNote(e.target.value)} style={{display:"block",width:"100%",padding:11,border:"1px solid #cbd5e1",borderRadius:7,marginTop:6}}/></label></section>
  <section style={cardStyle}><h2 style={{fontSize:17,marginBottom:12}}>가입 신청 목록 <small style={{fontWeight:400,color:"#64748b"}}>{rows.length}명</small></h2>
   <div style={{overflowX:"auto"}}><table style={{width:"100%",minWidth:850,borderCollapse:"collapse",fontSize:13}}><thead><tr>{["아이디 / 이름","소속 조직","신청 일시","상태","처리 일시 / 담당자","승인·거절"].map(t=><th key={t} style={{padding:"11px 8px",textAlign:"left",borderBottom:"1px solid #e2e8f0"}}>{t}</th>)}</tr></thead><tbody>{rows.map(row=><tr key={row.user_id} style={{borderBottom:"1px solid #e2e8f0"}}><td style={{padding:"12px 8px"}}><strong>{row.username}</strong><div style={{color:"#64748b"}}>{row.legal_name||"—"}</div></td><td>{row.organization_name||"본사 직속"}</td><td>{date(row.created_at)}</td><td>{labels[row.status]||row.status}</td><td>{row.decided_at?date(row.decided_at)+" / "+(row.decided_by_username||"—"):"—"}</td><td>{row.status==="PENDING"?<div style={{display:"flex",gap:6}}><button disabled={busy} onClick={()=>void decide(row.user_id,row.username,"APPROVED")} style={{border:0,background:"#166534",color:"white",borderRadius:6,padding:"8px 12px"}}>승인</button><button disabled={busy} onClick={()=>void decide(row.user_id,row.username,"REJECTED")} style={{border:"1px solid #d0d8e2",background:"white",borderRadius:6,padding:"8px 12px"}}>거절</button></div>:row.decision_note||"처리 완료"}</td></tr>)}</tbody></table>{!rows.length&&!loading&&<p style={{padding:16,color:"#64748b"}}>해당 조건의 가입 신청이 없습니다.</p>}</div>
  </section>
 </div>
}
