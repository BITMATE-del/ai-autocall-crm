"use client";
import {useEffect,useState} from "react";
import {useSearchParams} from "next/navigation";
import Link from "next/link";
import MemberHeader from "@/components/MemberHeader";
import "./style.css";
type Stock={id:string;code:string;name:string;type:string};
type Request={id:string;qty:string;declared_unit_price:string;declaration:string;evidence_reference:string;status:string;review_note:string|null;requested_at:string;name:string;code:string};
export default function InboundPage(){
 const params=useSearchParams();
 const preselectedCode=params.get("code")||"";
 const [term,setTerm]=useState(""),[query,setQuery]=useState(""),[stocks,setStocks]=useState<Stock[]>([]),[history,setHistory]=useState<Request[]>([]),[securityId,setSecurityId]=useState(""),[qty,setQty]=useState("1"),[price,setPrice]=useState("0"),[reference,setReference]=useState(""),[declaration,setDeclaration]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
 const loadHistory=async()=>{try{const r=await fetch("/api/unlisted/inbound",{cache:"no-store"});if(!r.ok)throw Error("로그인이 필요하거나 내역을 조회할 수 없습니다.");setHistory((await r.json()).requests||[])}catch(e){setError(String(e))}};
 useEffect(()=>{void loadHistory()},[]);
 useEffect(()=>{if(preselectedCode){setTerm(preselectedCode);setQuery(preselectedCode);}},[preselectedCode]);
 useEffect(()=>{const ctrl=new AbortController();void fetch("/api/unlisted/catalog?q="+encodeURIComponent(query)+"&limit=30",{signal:ctrl.signal,cache:"no-store"}).then(r=>r.ok?r.json():null).then(j=>{if(j?.items){setStocks(j.items);if(preselectedCode){const found=j.items.find((s:Stock)=>s.code===preselectedCode);if(found)setSecurityId(found.id)}}}).catch(()=>{});return()=>ctrl.abort()},[query]);
 const submit=async(e:React.FormEvent)=>{e.preventDefault();setMessage("");setError("");if(!securityId){setError("입고 신청할 종목을 선택해 주세요.");return}setBusy(true);try{const r=await fetch("/api/unlisted/inbound",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({securityId,qty:Number(qty),unitPrice:price,declaration,evidenceReference:reference})});const j=await r.json();if(!r.ok)throw Error(j.error||"신청에 실패했습니다.");setMessage("종목 입고신청이 접수되었습니다. 관리자 확인 후 처리 상태가 변경됩니다.");setSecurityId("");setQty("1");setPrice("0");setReference("");setDeclaration("");await loadHistory()}catch(e){setError(e instanceof Error?e.message:"요청 실패")}finally{setBusy(false)}};
 return <><MemberHeader/><main className="ui-main"><nav className="ui-crumb"><Link href="/unlisted">IPO 청약</Link> / 종목입고신청</nav><h1>종목입고신청</h1><p className="ui-subtitle">보유 중인 비상장주식 또는 공모주를 플랫폼에 입고하기 위한 신청입니다.</p>
 <div className="ui-panel"><h2>입고 신청서</h2><p className="ui-help">신청만으로 보유수량이 늘어나지 않습니다. 외부 증권계좌 이전 내역을 관리자가 확인한 후 입고 처리됩니다.</p>
 <form onSubmit={submit}><label>종목 검색<div className="ui-search"><input value={term} placeholder="종목명 또는 종목코드 입력" onChange={e=>setTerm(e.target.value)}/><button type="button" onClick={()=>setQuery(term.trim())}>검색</button></div></label>
 <label>입고 종목<select required value={securityId} onChange={e=>setSecurityId(e.target.value)}><option value="">종목을 선택해 주세요</option>{stocks.map(s=><option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}</select></label>
 <div className="ui-fields"><label>입고 수량 (주)<input required type="number" min="1" max="100000000" step="1" value={qty} onChange={e=>setQty(e.target.value)}/></label><label>취득 단가 (원)<input required type="number" min="0" step="0.01" value={price} onChange={e=>setPrice(e.target.value)}/></label></div>
 <label>입고 증빙 참조번호<input required minLength={5} maxLength={160} value={reference} onChange={e=>setReference(e.target.value)} placeholder="증권사 이전 접수번호 또는 거래 확인번호"/></label>
 <label>입고 신청 내용<textarea required minLength={10} maxLength={600} rows={3} value={declaration} onChange={e=>setDeclaration(e.target.value)} placeholder="보유 경위, 이전 증권사, 신청 내용 등을 입력해 주세요."/></label>
 {error&&<p role="alert" className="ui-error">{error}</p>}{message&&<p role="status" className="ui-success">{message}</p>}
 <button type="submit" className="ui-primary" disabled={busy}>{busy?"신청 처리 중":"종목입고신청"}</button>
 </form></div>
 <section className="ui-panel"><h2>입고신청 내역</h2>{history.length===0?<p className="ui-muted">입고 신청 내역이 없습니다.</p>:<div className="ui-scroll"><table><thead><tr><th>신청일시</th><th>종목</th><th>수량</th><th>상태</th><th>검토 내용</th></tr></thead><tbody>{history.map(t=><tr key={t.id}><td>{new Date(t.requested_at).toLocaleString("ko-KR")}</td><td>{t.name} ({t.code})</td><td>{Number(t.qty).toLocaleString()}주</td><td>{t.status==="PENDING"?"검토 중":t.status==="APPROVED"?"입고 확인":"반려"}</td><td>{t.review_note||"—"}</td></tr>)}</tbody></table></div>}</section>
 </main></>
}
