"use client";
import {useCallback,useEffect,useState} from "react";
type Block={ip:string;active:boolean;reason:string;created_at:string;updated_at:string};
type Audit={ip:string;action:string;reason:string;created_at:string};
export default function IpBlocksPage(){
 const [blocks,setBlocks]=useState<Block[]>([]),[history,setHistory]=useState<Audit[]>([]);
 const [ip,setIp]=useState(""),[reason,setReason]=useState(""),[loading,setLoading]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const load=useCallback(async()=>{try{
  const response=await fetch("/api/admin/ip-blocks",{cache:"no-store"});
  const json=await response.json();if(!response.ok)throw Error(json.error||"조회 실패");
  setBlocks(json.blocks||[]);setHistory(json.history||[]);setError("");
 }catch(e){setError(e instanceof Error?e.message:"조회 실패")}},[]);
 useEffect(()=>{void load()},[load]);
 useEffect(()=>{const value=new URLSearchParams(window.location.search).get("ip");if(value)setIp(value)},[]);
 async function block(){
  if(loading||!ip.trim()||reason.trim().length<5){setError("IP와 차단 사유를 5자 이상 입력해주세요.");return}
  if(!window.confirm(ip+" IP의 사이트 접속을 차단하시겠습니까? 이 IP를 사용하는 다른 회원도 영향을 받을 수 있습니다."))return;
  setLoading(true);setError("");setNotice("");
  try{
   const send=async(confirmed:boolean)=>fetch("/api/admin/ip-blocks",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ip:ip.trim(),reason:reason.trim(),confirmOwnIp:confirmed})});
   let response=await send(false),data=await response.json();
   if(response.status===409&&data.error==="OWN_IP_CONFIRMATION_REQUIRED"){
    if(!window.confirm("현재 관리자의 접속 IP와 동일합니다. 이 주소를 차단하시겠습니까?"))return;
    response=await send(true);data=await response.json();
   }
   if(!response.ok)throw Error(data.error||"차단 실패");
   setIp("");setReason("");setNotice("IP 차단이 저장되었습니다.");await load();
  }catch(e){setError(e instanceof Error?e.message:"차단 실패")}finally{setLoading(false)}
 }
 async function unblock(value:string){
  if(loading||!window.confirm(value+" IP의 차단을 해제하시겠습니까?"))return;
  setLoading(true);setError("");setNotice("");
  try{
   const response=await fetch("/api/admin/ip-blocks",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({ip:value,reason:"관리자 차단 해제"})});
   const data=await response.json();if(!response.ok)throw Error(data.error||"해제 실패");
   setNotice(value+" 차단 해제 완료");await load();
  }catch(e){setError(e instanceof Error?e.message:"해제 실패")}finally{setLoading(false)}
 }
 const inputStyle={border:"1px solid #dce3ed",borderRadius:8,padding:"11px 12px",width:"100%",background:"#fff",color:"#16233b"} as const;
 return <div style={{display:"grid",gap:16}}>
  <div className="am-heading"><div><h1>IP 접속 차단 관리</h1><p>계정 동결과 별도로 지정한 IP의 회원 사이트 접속을 제한합니다. 다른 계정의 거래·정산 기록은 변경되지 않습니다.</p></div><button type="button" className="am-secondary" onClick={()=>void load()}>새로고침</button></div>
  {error&&<p role="alert" style={{color:"#b42332",padding:12,background:"#fff1f2",borderRadius:8}}>{error}</p>}
  {notice&&<p role="status" style={{color:"#166534",padding:12,background:"#edfdf2",borderRadius:8}}>{notice}</p>}
  <section className="am-panel" style={{padding:20,display:"grid",gap:12}}>
   <h2 style={{fontSize:17,fontWeight:800}}>IP 차단 등록</h2>
   <label>차단 IP (IPv4 또는 IPv6)<input style={inputStyle} value={ip} onChange={e=>setIp(e.target.value)} placeholder="예: 203.0.113.10" autoComplete="off"/></label>
   <label>차단 사유<input style={inputStyle} value={reason} onChange={e=>setReason(e.target.value)} maxLength={300} placeholder="차단 사유 5자 이상"/></label>
   <p style={{fontSize:12,color:"#64748b"}}>해당 공인 IP를 공유하는 이용자도 함께 차단될 수 있습니다. VPN이나 모바일 네트워크 변경으로 IP가 달라지면 별도로 적용되지 않습니다. 관리자 도메인은 차단 대상에서 제외됩니다.</p>
   <button type="button" className="am-primary" disabled={loading} onClick={()=>void block()} style={{justifySelf:"start",padding:"11px 20px"}}>{loading?"처리 중":"IP 차단하기"}</button>
  </section>
  <section className="am-panel" style={{padding:20}}>
   <h2 style={{fontSize:17,fontWeight:800,marginBottom:12}}>차단 IP 목록 · {blocks.filter(b=>b.active).length}건</h2>
   <div style={{overflowX:"auto"}}><table className="am-table" style={{minWidth:660,width:"100%"}}><thead><tr><th>IP 주소</th><th>상태</th><th>차단 사유</th><th>수정 일시</th><th>관리</th></tr></thead><tbody>{blocks.map(b=><tr key={b.ip}><td>{b.ip}</td><td>{b.active?"차단 중":"해제"}</td><td>{b.reason}</td><td>{new Date(b.updated_at).toLocaleString("ko-KR")}</td><td>{b.active?<button type="button" className="am-secondary" disabled={loading} onClick={()=>void unblock(b.ip)}>차단 해제</button>:"—"}</td></tr>)}</tbody></table></div>
   {!blocks.length&&<p style={{padding:16,color:"#64748b"}}>등록된 IP 차단 내역이 없습니다.</p>}
  </section>
  <section className="am-panel" style={{padding:20}}>
   <h2 style={{fontSize:16,fontWeight:800,marginBottom:12}}>최근 처리 이력</h2>
   <div style={{overflowX:"auto"}}><table className="am-table" style={{minWidth:600,width:"100%"}}><thead><tr><th>시간</th><th>IP</th><th>처리</th><th>사유</th></tr></thead><tbody>{history.map((h,i)=><tr key={h.ip+String(h.created_at)+i}><td>{new Date(h.created_at).toLocaleString("ko-KR")}</td><td>{h.ip}</td><td>{h.action==="BLOCK"?"차단":"해제"}</td><td>{h.reason}</td></tr>)}</tbody></table></div>
  </section>
 </div>;
}
