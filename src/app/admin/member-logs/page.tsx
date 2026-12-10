"use client";
import {useStockNames} from "@/lib/use-stock-names";
import {useEffect,useState} from "react";
import {Activity,ArrowLeft,RefreshCcw,Search,TrendingUp,TrendingDown,Clock3} from "lucide-react";
type Member={id:string;username:string;legal_name:string|null;balance:number;created_at:string;last_login_at:string|null;last_seen_at:string|null;last_page:string|null};
type Summary={stockOrders:number;stockBuys:number;stockSells:number;cfdOrders:number;cfdActive:number;cfdSettled:number;stockProfit:number;stockLoss:number;cfdProfit:number;cfdLoss:number;totalProfit:number;totalLoss:number;netPnl:number;unverifiedStockSells:number};
type Event={id:string;kind:"STOCK"|"CFD"|"WALLET"|"ACTIVITY"|"ADMIN";event:string;symbol:string|null;detail:string;amount:number|null;pnl:number|null;at:string};
type Holding={symbol:string;qty:number;costKrw:number;averageCostKrw:number;priceKrw:number|null;marketValueKrw:number|null;unrealizedPnlKrw:number|null;returnPct:number|null;asOf:string|null;marketStatus:string|null;quoteError:string|null};
type ValuationSummary={totalHoldings:number;pricedHoldings:number;marketValueKrw:number;costKrw:number;unrealizedPnlKrw:number;asOf:string;complete:boolean;truncated:boolean};
type Detail={member:Member;summary:Summary;holdings:Holding[];valuationSummary:ValuationSummary;events:Event[];note:string;days:number};
const won=(n:number)=>Number(n||0).toLocaleString("ko-KR")+"원";
const time=(v:string|null)=>v?new Date(v).toLocaleString("ko-KR",{timeZone:"Asia/Seoul",hour12:false}):"기록 없음";
const pill={border:"1px solid #d7e0ee",borderRadius:7,padding:"9px 13px",background:"white",cursor:"pointer",color:"#233c60",fontWeight:600,fontSize:13};
const searchStyle={padding:"11px 13px",border:"1px solid #d7e0ee",borderRadius:8,width:"100%",maxWidth:400,fontSize:14,color:"#183350"};
export default function MemberLogs({scope="admin"}:{scope?:"admin"|"partner"}){
 const api="/api/"+scope+"/member-logs";
 const [members,setMembers]=useState<Member[]>([]),[memberId,setMemberId]=useState(""),[query,setQuery]=useState(""),[days,setDays]=useState(30),[filter,setFilter]=useState("ALL"),[detail,setDetail]=useState<Detail|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function loadMembers(q=query){
  setBusy(true);setError("");
  try{const r=await fetch(api+"?"+new URLSearchParams({q}),{cache:"no-store"});const j=await r.json();if(!r.ok)throw Error(j.error||"회원 조회 실패");setMembers(j.members||[])}
  catch(e){setError(e instanceof Error?e.message:"조회 실패")}finally{setBusy(false)}
 }
 async function loadDetail(id:string,period=days,silent=false){
  if(!silent){setBusy(true);setError("");}
  try{const r=await fetch(api+"?"+new URLSearchParams({memberId:id,days:String(period)}),{cache:"no-store"});const j=await r.json();if(!r.ok)throw Error(j.error||"회원 로그 조회 실패");setDetail(j);setMemberId(id)}
  catch(e){setError(e instanceof Error?e.message:"로그 조회 실패")}finally{if(!silent)setBusy(false)}
 }
 useEffect(()=>{if(!memberId)return;const timer=setInterval(()=>{if(document.visibilityState==="visible")void loadDetail(memberId,days,true)},30000);return()=>clearInterval(timer)},[memberId,days]);
 useEffect(()=>{const id=new URLSearchParams(window.location.search).get("memberId")||"";if(id){void loadDetail(id,30)}else{void loadMembers("")}},[]);
 const stockNames=useStockNames([...(detail?.holdings||[]).map(x=>x.symbol),...(detail?.events||[]).map(x=>x.symbol||"")]);
 const stockLabel=(code:string|null)=>code&&stockNames[code]?stockNames[code]+" ("+code+")":code||"—";
 const summary=detail?.summary;
 const valuation=detail?.valuationSummary;
 const filtered=(detail?.events||[]).filter(x=>filter==="ALL"||x.kind===filter);
 return <div style={{display:"grid",gap:16}}>
  <div className="am-heading"><div><h1>회원 통합 활동·거래 로그</h1><p>마지막 접속, 매수·매도, 실현 수익·손실, 원화 변동을 회원별로 확인합니다.</p></div><button className="am-refresh" disabled={busy} onClick={()=>memberId?void loadDetail(memberId):void loadMembers()}><RefreshCcw size={14}/> 새로고침</button></div>
  {error&&<div className="am-error" role="alert">{error}</div>}
  {!detail?<section className="am-panel" style={{padding:18,display:"grid",gap:14}}>
   <div style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"center"}}><Search size={18} color="#7a8b9f"/><input style={searchStyle} placeholder="회원 아이디 · 실명 검색" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")void loadMembers()}}/><button type="button" style={pill} onClick={()=>void loadMembers()}>검색</button><span style={{fontSize:12,color:"#66788e"}}>검색 결과 최대 100명</span></div>
   <div style={{overflowX:"auto"}}><table className="am-table"><thead><tr>{["회원","마지막 로그인","마지막 활동","원화 잔액","가입일","상세"].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{members.map(m=><tr key={m.id}><td><strong>{m.legal_name||m.username}</strong><div style={{fontSize:12,color:"#76869c"}}>{m.username}</div></td><td>{time(m.last_login_at)}</td><td>{time(m.last_seen_at)}<div style={{fontSize:11,color:"#7b8ca5"}}>{m.last_page||""}</div></td><td>{won(m.balance)}</td><td>{time(m.created_at)}</td><td><button type="button" style={pill} onClick={()=>{window.history.replaceState(null,"","?memberId="+m.id);void loadDetail(m.id)}}>로그 보기</button></td></tr>)}</tbody></table>{!members.length&&<div style={{padding:20,color:"#718098"}}>{busy?"조회 중":"검색된 회원이 없습니다."}</div>}</div>
  </section>:<>
    <div style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}><button style={pill} onClick={()=>{setDetail(null);setMemberId("");setFilter("ALL");window.history.replaceState(null,"",window.location.pathname);void loadMembers()}}><ArrowLeft size={14} style={{display:"inline",verticalAlign:"middle"}}/> 회원 목록</button><h2 style={{margin:0,fontSize:20}}>{detail.member.legal_name||detail.member.username} <span style={{fontSize:13,color:"#718096",fontWeight:500}}>{detail.member.username}</span></h2><span style={{marginLeft:"auto",fontSize:13}}>기간</span><select value={days} onChange={e=>{const n=Number(e.target.value);setDays(n);void loadDetail(memberId,n)}} style={{...searchStyle,width:"auto"}}><option value={7}>최근 7일</option><option value={30}>최근 30일</option><option value={90}>최근 90일</option><option value={0}>전체 기간</option></select></div>
    <section className="am-panel" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(175px,1fr))",gap:12,padding:18}}>
      <div><div style={{fontSize:12,color:"#78889e"}}><Clock3 size={13} style={{display:"inline"}}/> 마지막 로그인</div><strong>{time(detail.member.last_login_at)}</strong></div>
      <div><div style={{fontSize:12,color:"#78889e"}}>마지막 활동</div><strong>{time(detail.member.last_seen_at)}</strong><div style={{fontSize:12,color:"#78889e"}}>{detail.member.last_page||"기록 없음"}</div></div>
      <div><div style={{fontSize:12,color:"#78889e"}}>현재 원화 잔액</div><strong>{won(detail.member.balance)}</strong></div>
      <div><div style={{fontSize:12,color:"#78889e"}}>가입일</div><strong>{time(detail.member.created_at)}</strong></div>
    </section>
    {summary&&<section style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12}}>
      {[{title:"실현 수익",value:summary.totalProfit,icon:TrendingUp,color:"#146d4b"},{title:"실현 손실",value:summary.totalLoss,icon:TrendingDown,color:"#b33a50"},{title:"실현 순손익",value:summary.netPnl,icon:Activity,color:summary.netPnl>=0?"#146d4b":"#b33a50"}].map(x=><div className="am-panel" key={x.title} style={{padding:18}}><div style={{fontSize:13,color:"#718095"}}><x.icon size={15} style={{verticalAlign:"middle"}}/> {x.title}</div><strong style={{fontSize:23,color:x.color}}>{won(x.value)}</strong></div>)}
      <div className="am-panel" style={{padding:18}}><div style={{fontSize:13,color:"#718095"}}>거래 횟수</div><strong style={{fontSize:23}}>{(summary.stockOrders+summary.cfdOrders).toLocaleString()}건</strong><div style={{fontSize:12,color:"#74869c"}}>주식 {summary.stockBuys}매수·{summary.stockSells}매도 / CFD {summary.cfdOrders}건</div></div>
    </section>}
    {valuation&&<section className="am-panel" style={{padding:18,display:"grid",gap:14}}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><h3 style={{fontSize:17,margin:0}}>보유주식 평가손익 <span style={{fontSize:12,fontWeight:500,color:"#718095"}}>(미실현 · 30초 간격 조회)</span></h3><span style={{fontSize:12,color:"#718095"}}>조회 {time(valuation.asOf)} · {valuation.pricedHoldings}/{valuation.totalHoldings}종목 시세 확인</span></div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(165px,1fr))",gap:12}}>
       <div><div style={{fontSize:12,color:"#718095"}}>보유주식 평가금액</div><strong style={{fontSize:21}}>{valuation.complete?won(valuation.marketValueKrw):"일부 시세 미확인"}</strong></div>
       <div><div style={{fontSize:12,color:"#718095"}}>보유주식 평가손익</div><strong style={{fontSize:21,color:valuation.unrealizedPnlKrw>=0?"#146d4b":"#b33a50"}}>{valuation.complete?(valuation.unrealizedPnlKrw>0?"+":"")+won(valuation.unrealizedPnlKrw):"일부 시세 미확인"}</strong></div>
       <div><div style={{fontSize:12,color:"#718095"}}>평가 수익률</div><strong style={{fontSize:21,color:valuation.unrealizedPnlKrw>=0?"#146d4b":"#b33a50"}}>{valuation.complete&&valuation.costKrw>0?(valuation.unrealizedPnlKrw/valuation.costKrw*100).toFixed(2)+"%":"—"}</strong></div>
      </div>
      <div style={{overflowX:"auto"}}><table className="am-table" style={{minWidth:730}}><thead><tr>{["종목명 / 코드","보유 수량","평균매입가","현재가","평가금액","평가손익","수익률","시세 기준"].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{(detail.holdings||[]).map(h=><tr key={h.symbol}><td><strong>{stockNames[h.symbol]||h.symbol}</strong>{stockNames[h.symbol]&&<div style={{fontSize:11,color:"#64748b"}}>{h.symbol}</div>}</td><td>{h.qty.toLocaleString("ko-KR")}주</td><td>{won(h.averageCostKrw)}</td><td>{h.priceKrw!==null?won(h.priceKrw):"조회 불가"}</td><td>{h.marketValueKrw!==null?won(h.marketValueKrw):"—"}</td><td style={{fontWeight:700,color:h.unrealizedPnlKrw===null?"#718095":h.unrealizedPnlKrw>=0?"#146d4b":"#b33a50"}}>{h.unrealizedPnlKrw===null?"—":(h.unrealizedPnlKrw>0?"+":"")+won(h.unrealizedPnlKrw)}</td><td>{h.returnPct===null?"—":(h.returnPct>0?"+":"")+h.returnPct.toFixed(2)+"%"}</td><td style={{fontSize:12,color:"#718095"}}>{h.asOf?time(h.asOf):"시세 확인 불가"}{h.marketStatus==="CLOSED"&&<div>장 마감 기준</div>}</td></tr>)}</tbody></table>{!detail.holdings?.length&&<p style={{fontSize:13,color:"#718095",padding:12}}>현재 보유 중인 주식이 없습니다.</p>}</div>
      <div style={{fontSize:12,color:"#718095",lineHeight:1.65}}>매도 전 손익은 평가손익이며 실현손익과 합산하지 않습니다. 종목별 시세는 최대 30초마다 다시 조회합니다. 시세가 확인되지 않으면 추정값을 표시하지 않습니다.{!valuation.complete&&valuation.totalHoldings>0?" 일부 종목의 시세가 없어 전체 평가합계는 표시하지 않습니다.":""}</div>
    </section>}
    {summary&&<section className="am-panel" style={{padding:16,display:"flex",gap:22,flexWrap:"wrap",fontSize:13}}><div>주식 실현 <strong style={{color:"#196b4c"}}>+{won(summary.stockProfit)}</strong> / 손실 <strong style={{color:"#b43f50"}}>-{won(summary.stockLoss)}</strong></div><div>CFD 실현 <strong style={{color:"#196b4c"}}>+{won(summary.cfdProfit)}</strong> / 손실 <strong style={{color:"#b43f50"}}>-{won(summary.cfdLoss)}</strong></div><div>진행 중 CFD <strong>{summary.cfdActive}건</strong></div>{summary.unverifiedStockSells>0&&<div style={{color:"#a05f20"}}>과거 손익 미기록 매도 {summary.unverifiedStockSells}건</div>}</section>}
    <section className="am-panel" style={{padding:18,display:"grid",gap:12}}>
      <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}><h3 style={{fontSize:17,marginRight:"auto"}}>시간순 활동·거래 기록</h3>{[["ALL","전체"],["STOCK","주식"],["CFD","CFD"],["WALLET","지갑"],["ACTIVITY","접속·활동"],["ADMIN","관리자 변경"]].map(([k,label])=><button type="button" key={k} onClick={()=>setFilter(k)} style={{...pill,background:filter===k?"#284c8a":"white",color:filter===k?"white":"#284c8a",padding:"7px 10px"}}>{label}</button>)}</div>
      <div style={{overflowX:"auto",maxHeight:620,overflowY:"auto"}}><table className="am-table"><thead><tr>{["시각","유형","내용","종목","거래·변동금액","실현손익"].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{filtered.map(x=><tr key={x.kind+x.id}><td style={{whiteSpace:"nowrap"}}>{time(x.at)}</td><td>{x.kind==="STOCK"?"주식":x.kind==="CFD"?"CFD":x.kind==="WALLET"?"지갑":x.kind==="ADMIN"?"관리자":"활동"}</td><td><strong>{x.event}</strong><div style={{fontSize:12,color:"#789"}}>{x.detail}</div></td><td>{stockLabel(x.symbol)}</td><td>{x.amount==null?"—":won(x.amount)}</td><td style={{color:x.pnl==null?"#8190a5":x.pnl>=0?"#16714d":"#b73950",fontWeight:700}}>{x.pnl==null?"—":(x.pnl>0?"+":"")+won(x.pnl)}</td></tr>)}</tbody></table>{!filtered.length&&<p style={{color:"#8593a4",padding:14}}>해당 기간에 기록된 내역이 없습니다.</p>}</div>
      <p style={{color:"#76869a",fontSize:12,lineHeight:1.6,margin:0}}>{detail.note} · 시간순 최대 300건, 유형별 최대 150건 표시 · 실현손익은 매도·정산 완료 기준입니다. 보유주식 평가손익은 위 별도 항목에서 확인할 수 있습니다.</p>
    </section>
  </>}
 </div>;
}
