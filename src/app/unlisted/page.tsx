"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import MemberHeader from "@/components/MemberHeader";
import UnlistedCatalog from "@/components/UnlistedCatalog";
import "./style.css";
type Holding={security_id:string;qty:string;reserved:string;cost:string;average_price:string;name:string;code:string;type:string;stage:string;offer_min:string;offer_max:string;reference_buy:string;reference_sell:string;logo_data:string|null};
type Event={id:string;security_id:string;action:string;qty:string;unit_price:string;created_at:string;name:string;code:string};
type Request={id:string;security_id:string;qty:string;status:string;requested_at:string;reviewed_at:string|null};
type ResponseData={account:{username:string;name:string};holdings:Holding[];events:Event[];requests:Request[]};
const KR=(n:number)=>Math.round(n).toLocaleString("ko-KR")+"원";
const SIGN=(n:number)=>n>0?"+"+KR(n):n<0?"-"+KR(Math.abs(n)):"+0원";
const DATE=(s:string)=>new Date(s).toLocaleString("ko-KR",{year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"});
const ACTION:Record<string,string>={GRANT:"입고 · 지급",BUY:"입고 · 매수",CONFIRM:"입고 · 예약 확정",RESERVE:"예약 등록",CANCEL:"예약 취소",RECALL:"출고 · 회수",SELL:"출고 · 매도",TRANSFER_OUT:"출고 완료",VERIFIED_INBOUND:"입고 · 외부 확인",AVG:"평균단가 변경"};
function valuation(h:Holding){const price=Number(h.offer_max)>0?Number(h.offer_max):Number(h.offer_min);return price>0?price*Number(h.qty):null}
export default function UnlistedMyPage(){
 const [data,setData]=useState<ResponseData|null>(null),[error,setError]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[selected,setSelected]=useState(""),[qty,setQty]=useState("");
 const transferRef=useRef<HTMLElement|null>(null);
 const load=useCallback(async()=>{try{const r=await fetch("/api/unlisted",{cache:"no-store"});if(!r.ok){if(r.status===401){setError("로그인이 필요한 서비스입니다.");return}throw Error("보유 내역을 불러오지 못했습니다.")}setData(await r.json());setError("")}catch(e){setError(e instanceof Error?e.message:"일시적으로 조회할 수 없습니다.")}},[]);
 useEffect(()=>{void load()},[load]);
 const active=data?.holdings.filter(h=>Number(h.qty)>0)||[];
 const summary=useMemo(()=>{const known=active.filter(h=>valuation(h)!==null);const evaluated=known.reduce((a,h)=>a+(valuation(h)||0),0);const cost=known.reduce((a,h)=>a+Number(h.cost),0);return {count:active.length,value:evaluated,profit:evaluated-cost,partial:known.length!==active.length,available:known.length>0}},[data]);
 const outstanding=useMemo(()=>new Map<string,number>((data?.requests||[]).filter(t=>t.status==="PENDING").reduce((m,t)=>m.set(t.security_id,(m.get(t.security_id)||0)+Number(t.qty)),new Map<string,number>())),[data]);
 const transferable=active.filter(h=>h.stage==="LISTED"&&Number(h.qty)>(outstanding.get(h.security_id)||0));
 const chooseTransfer=()=>{transferRef.current?.scrollIntoView({behavior:"smooth",block:"start"})};
 const requestTransfer=async()=>{const h=transferable.find(x=>x.security_id===selected),n=Number(qty);if(!h||!Number.isSafeInteger(n)||n<=0||n>Number(h.qty)-(outstanding.get(h.security_id)||0)){setMessage("종목과 신청 가능 수량을 확인해 주세요.");return}setBusy(true);setMessage("");try{const r=await fetch("/api/unlisted",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({securityId:selected,qty:n})});const j=await r.json();if(!r.ok)throw Error(j.error==="AFTER_8AM_ONLY"?"오전 8시 이후 신청할 수 있습니다.":j.error==="NOT_LISTED"?"상장 완료된 종목만 신청할 수 있습니다.":j.error==="INSUFFICIENT_AVAILABLE_SHARES"?"신청 가능한 보유수량을 초과했습니다.":"출고신청을 접수하지 못했습니다.");setMessage("출고신청이 접수되었습니다.");setQty("");setSelected("");await load()}catch(e){setMessage(e instanceof Error?e.message:"신청에 실패했습니다.")}finally{setBusy(false)}};
 const label=data?.account.name?.trim()||data?.account.username||"회원";
 return <><MemberHeader/><div className="up-outer"><div className="up-frame">
 <header className="up-mini"><div><strong>비상장</strong><span className="up-mini-sep"/>공모주 마이페이지</div><Link href="/assets">← 홈으로</Link></header>
 <main className="up-main"><h1>{label}님의 보유 종목</h1>
 <div className="up-summary" aria-label="보유 종목 요약"><div><span>보유 종목수</span><strong>{data?summary.count.toLocaleString():"—"}개</strong></div><div><span>총 평가금액</span><strong>{!data?"—":!summary.available&&summary.count?"산정 불가":KR(summary.value)}{summary.partial&&summary.available&&<small> 일부</small>}</strong></div><div><span>평가손익</span><strong className={summary.profit>0?"up-profit":summary.profit<0?"up-loss":""}>{!data?"—":!summary.available&&summary.count?"—":SIGN(summary.profit)} <small>{summary.available&&summary.value>0?"("+((summary.profit/(summary.value-summary.profit||1))*100).toFixed(2)+"%)":"(—)"}</small></strong></div></div>
 {error&&<p className="up-alert" role="alert">{error} {error.includes("로그인")&&<Link href="/auth">로그인</Link>}</p>}
 <section className="up-holdings" aria-label="보유 종목 목록">{!data&&!error&&<div className="up-empty">보유 종목을 불러오는 중입니다.</div>}{data&&data.holdings.length===0&&<div className="up-empty">현재 지급되거나 예약된 종목이 없습니다.</div>}{data?.holdings.map(h=>{const val=valuation(h),profit=val===null?null:val-Number(h.cost);return <article className="up-stock" key={h.security_id}><div className="up-stock-head">{h.logo_data?<img src={h.logo_data} alt="" width={40} height={40}/>:<span className="up-stock-mark">{h.name.slice(0,1)}</span>}<div><strong>{h.name}</strong><small>{h.code} · {h.type==="IPO"?"공모주":h.type==="PRE_IPO"?"상장예정주":"비상장"}</small></div><span className="up-stage">{h.stage==="LISTED"?"상장완료":h.stage==="OFFERING"?"공모진행":h.stage==="UPCOMING"?"청약예정":"상장준비"}</span></div><div className="up-stock-data"><div><span>보유수량</span><b>{Number(h.qty).toLocaleString()}주</b></div><div><span>예정수량</span><b>{Number(h.reserved).toLocaleString()}주</b></div><div><span>평균단가</span><b>{KR(Number(h.average_price))}</b></div><div><span>평가금액</span><b>{val===null?"—":KR(val)}</b></div><div><span>평가손익</span><b className={profit!==null&&profit>0?"up-profit":profit!==null&&profit<0?"up-loss":""}>{profit===null?"—":SIGN(profit)}</b></div></div></article>})}</section>
 <UnlistedCatalog/>
 <div className="up-transfer-button"><Link href="/unlisted/inbound" className="up-inbound-link">+ &nbsp;종목입고신청</Link></div>
 <div className="up-transfer-button"><button onClick={chooseTransfer}>⇄ &nbsp;출고신청</button></div>
 <section className="up-section"><h2>입고/출고 내역</h2>{!data||data.events.length===0?<p className="up-muted">입고/출고 내역이 없습니다.</p>:<div className="up-table-wrap"><table><thead><tr><th>처리일시</th><th>종목</th><th>구분</th><th>수량</th><th>단가</th></tr></thead><tbody>{data.events.map(e=><tr key={e.id}><td>{DATE(e.created_at)}</td><td>{e.name} <small>{e.code}</small></td><td>{ACTION[e.action]||e.action}</td><td>{Number(e.qty).toLocaleString()}주</td><td>{KR(Number(e.unit_price))}</td></tr>)}</tbody></table></div>}</section>
 <section className="up-section"><h2>◷ 출고 신청 목록</h2>{!data||data.requests.length===0?<p className="up-muted">출고 신청 내역이 없습니다.</p>:<div className="up-table-wrap"><table><thead><tr><th>신청일시</th><th>종목</th><th>수량</th><th>상태</th></tr></thead><tbody>{data.requests.map(t=>{const h=data.holdings.find(h=>h.security_id===t.security_id);return <tr key={t.id}><td>{DATE(t.requested_at)}</td><td>{h?.name||"종목"}</td><td>{Number(t.qty).toLocaleString()}주</td><td>{t.status==="PENDING"?"검토 중":t.status==="APPROVED"?"출고 승인":"반려"}</td></tr>})}</tbody></table></div>}</section>
 <section className="up-section up-transfer-form" ref={transferRef}><h2>출고신청</h2><p className="up-muted">상장 완료된 종목은 상장당일 오전 8시 이후 본인 증권계좌로 출고를 신청할 수 있습니다. 신청 후 관리자 확인이 필요합니다.</p>{transferable.length===0?<p className="up-muted">현재 출고신청 가능한 종목이 없습니다.</p>:<div className="up-form-controls"><label>출고 종목<select value={selected} onChange={e=>{setSelected(e.target.value);setQty("")}}><option value="">종목 선택</option>{transferable.map(h=><option key={h.security_id} value={h.security_id}>{h.name} (신청 가능 {(Number(h.qty)-(outstanding.get(h.security_id)||0)).toLocaleString()}주)</option>)}</select></label><label>출고 수량<input type="number" min="1" step="1" value={qty} onChange={e=>setQty(e.target.value)} placeholder="수량 입력"/></label><button disabled={busy||!selected||!qty} onClick={()=>void requestTransfer()}>신청하기</button></div>}{message&&<p className="up-feedback" role="status">{message}</p>}</section>
 
 </main></div></div></>
}
