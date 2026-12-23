"use client";
import MemberHeader from "@/components/MemberHeader";
import {useEffect,useState} from "react";
import Link from "next/link";
import {Wallet,UserRound,History,ShieldCheck,ArrowUpRight,ArrowDownRight,LogOut,RefreshCw,ChevronRight,X} from "lucide-react";
import "./style.css";
type Trade={id:string;symbol:string;direction:string;duration_minutes:number;amount_krw:number;result:string|null;status:string;payout_krw:number|null;created_at:string};
type Ledger={id:string;kind:string;delta_krw:number;created_at:string};
type StockPosition={symbol:string;qty:string;cost_krw:string;locked_qty:string;sellable_qty:string;unlock_at:string|null};
type StockQuote={price:number;name:string;asOf:string|null};
type Data={account:{username:string;name:string;bank:string;accountMasked:string;accountHolder:string;bankVerified:boolean;joinedAt:string|null;referral:string|null};wallet:{balance:number};summary:{active:number;completed:number;profit:number};trades:Trade[];ledger:Ledger[]};
const ledgerLabels:Record<string,string>={ADMIN_ADJUSTMENT:"잔액 조정",CFD_STAKE:"CFD 주문 차감",CFD_PAYOUT:"CFD 거래 정산",STOCK_BUY:"국내주식 매수",STOCK_SELL:"국내주식 매도",STOCK_INTERNAL_BUY:"국내주식 매수",STOCK_INTERNAL_SELL:"국내주식 매도",DEPOSIT:"입금",WITHDRAW:"출금",WITHDRAWAL:"출금",DEPOSIT_APPROVED:"입금 반영",WITHDRAWAL_APPROVED:"출금 처리",FUNDING_DEPOSIT:"입금 반영",FUNDING_WITHDRAW:"출금 처리",REFUND:"환불",TRANSFER_IN:"이체 입금",TRANSFER_OUT:"이체 출금"};
const ledgerLabel=(kind:string,delta:number)=>ledgerLabels[kind]||(kind.startsWith("ADMIN_")?"계좌 조정":kind.startsWith("CFD_")?"CFD 거래 내역":kind.startsWith("STOCK_")?"국내주식 거래 내역":delta>=0?"잔액 증가":"잔액 감소");
const won=(n:number)=>"₩"+Math.round(n||0).toLocaleString("ko-KR");
const date=(s:string)=>new Date(s).toLocaleString("ko-KR",{year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit"});
export default function AssetsPage(){
const [stockPositions,setStockPositions]=useState<StockPosition[]>([]),[stockQuotes,setStockQuotes]=useState<Record<string,StockQuote>>({}),[stockPositionError,setStockPositionError]=useState(""),[stockNames,setStockNames]=useState<Record<string,string>>({}),[stockOrders,setStockOrders]=useState<{id:string;symbol:string;side:string;qty:string;price_krw:string;gross_krw:string;status:string;created_at:string}[]>([]),[tickets,setTickets]=useState<{id:string;message:string;reply:string|null;read_at:string|null;created_at:string;category?:string}[]>([]),[ticketText,setTicketText]=useState("입금계좌 안내 부탁드립니다."),[ticketOpen,setTicketOpen]=useState(false),[ticketBusy,setTicketBusy]=useState(false),[transferNotice,setTransferNotice]=useState(""),[fundingKind,setFundingKind]=useState<"DEPOSIT"|"WITHDRAW"|null>(null),[fundingAmount,setFundingAmount]=useState(""),[fundingBusy,setFundingBusy]=useState(false),[fundingHistory,setFundingHistory]=useState<{id:string;kind:string;amount_krw:number;status:string;created_at:string;partner_reply?:string|null}[]>([]),[data,setData]=useState<Data|null>(null),[status,setStatus]=useState<"loading"|"ready"|"login"|"error">("loading"),[tab,setTab]=useState<"trades"|"stocks"|"ledger">("trades"),[busy,setBusy]=useState(false);
async function loadStockPositions(){
 try{
  const r=await fetch("/api/stocks/trade",{cache:"no-store"});
  if(!r.ok)throw Error("POSITION_UNAVAILABLE");
  const j=await r.json();
  setStockPositions(Array.isArray(j.positions)?j.positions:[]);
  if(Array.isArray(j.orders))setStockOrders(j.orders);
  setStockPositionError("");
 }catch{setStockPositionError("보유 주식 정보를 불러오지 못했습니다. 새로고침해 주세요.")}
}
async function reload(){void loadStockPositions();setBusy(true);try{const r=await fetch("/api/assets",{cache:"no-store"});if(r.status===401){setStatus("login");return}if(!r.ok)throw Error();setData(await r.json());setStatus("ready")}catch{setStatus("error")}finally{setBusy(false)}}
async function loadTickets(){try{const r=await fetch("/api/support",{cache:"no-store"});if(r.ok)setTickets(((await r.json()).tickets||[]).filter((t:{category?:string})=>t.category==="DEPOSIT_ACCOUNT"))}catch{}}useEffect(()=>{void loadTickets();const tid=setInterval(()=>void loadTickets(),15000);return()=>clearInterval(tid)},[]);useEffect(()=>{void reload();void loadStockPositions();void fetch("/api/funding",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(j=>{if(j?.requests)setFundingHistory(j.requests)}).catch(()=>{})},[]);
useEffect(()=>{
 const codes=[...new Set([...stockOrders.map(o=>o.symbol),...stockPositions.map(p=>p.symbol)].filter(x=>/^[A-Z0-9]{6}$/.test(x)))];
 if(!codes.length)return;
 let cancelled=false;
 const load=async()=>{
  try{
   const response=await fetch("/api/stocks/catalog?codes="+encodeURIComponent(codes.join(",")),{cache:"no-store"});
   if(!response.ok)return;
   const json=await response.json();
   if(!cancelled&&json?.names&&typeof json.names==="object"){
    const names:Record<string,string>={};
    for(const code of codes){const name=json.names[code];if(typeof name==="string"&&name.trim())names[code]=name.trim()}
    setStockNames(prev=>({...prev,...names}));
   }
  }catch{ /* Keep original code rather than inventing a company name on directory outage. */ }
 };
 void load();
 return()=>{cancelled=true};
},[stockOrders,stockPositions]);
useEffect(()=>{
 const held=stockPositions.filter(p=>Number(p.qty)>0);
 if(!held.length){setStockQuotes({});return}
 let cancelled=false,working=false;
 const load=async()=>{
  if(cancelled||working||document.visibilityState==="hidden")return;working=true;
  const updates:Record<string,StockQuote>={};
  await Promise.all(held.map(async p=>{
   try{
    const r=await fetch("/api/stocks/reference-price?symbol="+encodeURIComponent(p.symbol),{cache:"no-store",signal:AbortSignal.timeout(9000)});
    if(!r.ok)return;
    const j=await r.json(),v=Number(j.price);
    if(Number.isFinite(v)&&v>0)updates[p.symbol]={price:v,name:typeof j.name==="string"?j.name:p.symbol,asOf:j.asOf||null};
   }catch{/* Show unavailable when no verified reference quote exists. */}
  }));
  if(!cancelled)setStockQuotes(old=>({...old,...updates}));
  working=false;
 };
 void load();const timer=setInterval(()=>void load(),30000);
 const resume=()=>{if(document.visibilityState==="visible")void load()};
 document.addEventListener("visibilitychange",resume);
 return()=>{cancelled=true;clearInterval(timer);document.removeEventListener("visibilitychange",resume)};
},[stockPositions.map(p=>p.symbol).join(",")]);
async function sendTicket(){setTicketBusy(true);try{const r=await fetch("/api/support",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({message:ticketText})});const j=await r.json();setTransferNotice(r.ok?"입금계좌 문의가 접수되었습니다. 고객센터 답변이 등록되면 이 화면에 안내됩니다.":"문의 접수에 실패했습니다. 다시 시도해 주세요.");if(r.ok){setTicketOpen(false);await loadTickets()}}catch{setTransferNotice("문의 접수에 실패했습니다. 다시 시도해 주세요.")}finally{setTicketBusy(false)}}async function readTicket(id:string){await fetch("/api/support",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"READ",id})});await loadTickets()}async function submitFunding(){if(!fundingKind)return;setFundingBusy(true);try{const response=await fetch("/api/funding",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind:fundingKind,amount:Number(fundingAmount)})});const result=await response.json();if(!response.ok){setTransferNotice(result.error==="INSUFFICIENT_AVAILABLE_BALANCE"?"출금 가능 잔고가 부족합니다.":result.error==="TOO_MANY_PENDING"?"처리 대기 중인 신청은 최대 3건입니다.":"신청 오류: "+result.error);return}setTransferNotice("신청이 접수되었습니다. 처리 상태는 신청 내역에서 확인할 수 있습니다.");setFundingKind(null);setFundingAmount("");const r=await fetch("/api/funding",{cache:"no-store"});if(r.ok)setFundingHistory((await r.json()).requests||[])}catch{setTransferNotice("신청을 접수할 수 없습니다. 다시 시도해 주세요.")}finally{setFundingBusy(false)}}
const [passwordOpen,setPasswordOpen]=useState(false),[passwordBusy,setPasswordBusy]=useState(false),[passwordMessage,setPasswordMessage]=useState(""),[currentPassword,setCurrentPassword]=useState(""),[newPassword,setNewPassword]=useState(""),[confirmPassword,setConfirmPassword]=useState("");
async function changePassword(){
 if(passwordBusy)return;
 if(newPassword!==confirmPassword){setPasswordMessage("새 비밀번호 확인이 일치하지 않습니다.");return}
 setPasswordBusy(true);setPasswordMessage("");
 try{const r=await fetch("/api/account/password",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({currentPassword,newPassword}),signal:AbortSignal.timeout(12000)});const j=await r.json();if(!r.ok)throw Error(j.error==="CURRENT_PASSWORD_INCORRECT"?"현재 비밀번호가 올바르지 않습니다.":j.error==="PASSWORD_POLICY"?"새 비밀번호는 12자 이상이며 영문·숫자·특수문자를 포함해야 합니다.":j.error==="TOO_MANY_ATTEMPTS"?"시도 횟수가 초과됐습니다. 1시간 뒤 재시도하세요.":"비밀번호 변경에 실패했습니다.");setPasswordMessage("비밀번호가 변경됐습니다.");setCurrentPassword("");setNewPassword("");setConfirmPassword("");setPasswordOpen(false)}
 catch(e){setPasswordMessage(e instanceof Error?e.message:"비밀번호 변경 실패")}finally{setPasswordBusy(false)}
}
async function logout(){await fetch("/api/auth/logout",{method:"POST"});location.assign("/auth")}
return <div className="myRoot"><MemberHeader/><main className="myMain"><div className="myTitle"><div><p>MY ACCOUNT</p><h1>내 자산 · 마이페이지</h1><span>원화 잔고와 거래 내역, 회원정보를 한곳에서 확인하세요.</span></div><button className="myRefresh" onClick={reload} disabled={busy}><RefreshCw size={15}/> 새로고침</button></div>{status==="loading"?<div className="myEmpty">계좌 정보를 불러오는 중입니다.</div>:status==="login"?<div className="myEmpty"><h2>로그인이 필요합니다</h2><p>로그인하면 내 자산과 회원정보를 확인할 수 있습니다.</p><Link href="/auth" className="myAction">로그인 / 회원가입 <ChevronRight size={16}/></Link></div>:status==="error"?<div className="myEmpty"><h2>계좌 정보를 불러오지 못했습니다.</h2><button onClick={reload}>다시 시도</button></div>:data&&<><div className="myCards"><section className="myBalance"><div className="myLine"><Wallet size={19}/><span>원화 보유 자산</span></div><strong>{won(data.wallet.balance)}</strong><p>사용 가능한 원화 잔고</p><button className="ticketOpen" onClick={()=>setTicketOpen(!ticketOpen)}>입금계좌 문의{tickets.some(t=>t.reply&&!t.read_at)?" · 새 답변 도착":""}</button><div className="balanceActions"><div className="balanceLinks"><Link href="/assets/crypto">코인 입출금 <ArrowUpRight size={15}/></Link><Link href="/cfd">CFD 거래 바로가기 <ArrowUpRight size={15}/></Link><Link href="/stock">국내주식 거래하기 <ArrowUpRight size={15}/></Link></div><div className="balanceTransfers"><button type="button" onClick={()=>{setFundingKind("DEPOSIT");setTransferNotice("")}}>입금</button><button type="button" onClick={()=>{setFundingKind("WITHDRAW");setTransferNotice("")}}>출금</button></div></div>{fundingKind&&<div className="fundingForm"><strong>{fundingKind==="DEPOSIT"?"입금 신청":"출금 신청"}</strong><p>금액을 정확히 입력해주세요.</p><input type="number" min="10000" max="100000000" step="1000" inputMode="numeric" placeholder="신청금액 (원)" value={fundingAmount} onChange={e=>setFundingAmount(e.target.value)}/><div><button onClick={submitFunding} disabled={fundingBusy}>신청 접수</button><button onClick={()=>setFundingKind(null)}>취소</button></div></div>}{ticketOpen&&<div className="fundingForm"><strong>입금계좌 문의</strong><p>고객센터에 문의를 남기면 담당자가 확인 후 답변합니다.</p><textarea rows={3} maxLength={1000} value={ticketText} onChange={e=>setTicketText(e.target.value)}/><div><button disabled={ticketBusy} onClick={sendTicket}>문의 접수</button><button onClick={()=>setTicketOpen(false)}>닫기</button></div></div>}{tickets.length>0&&<div className="ticketHistory">{tickets.slice(0,3).map(t=><div key={t.id}><small>{new Date(t.created_at).toLocaleString("ko-KR")}</small><p>{t.message}</p>{t.reply?<><strong>고객센터: {t.reply}</strong>{!t.read_at&&<button onClick={()=>readTicket(t.id)}>답변 확인</button>}</>:<span>답변 대기</span>}</div>)}</div>}{transferNotice&&<div className="transferNotice" role="status">{transferNotice}</div>}</section><section className="myMetric"><div><span>진행 중 거래</span><History size={18}/></div><strong>{data.summary.active}<small>건</small></strong><p>CFD 진행 중인 포지션</p></section><section className="myMetric"><div><span>완료된 거래</span><ShieldCheck size={18}/></div><strong>{data.summary.completed}<small>건</small></strong><p>최근 조회 범위의 거래</p></section><section className="myMetric"><div><span>완료 거래 순손익</span><ArrowUpRight size={18}/></div><strong className={data.summary.profit<0?"negative":""}>{won(data.summary.profit)}</strong><p>최근 조회 범위 기준</p></section></div><div className="myColumns"><section className="myPanel"><div className="myPanelTitle"><div><h2>거래 및 잔액 내역</h2><p>회원 계좌 정보</p></div><div className="myTabs"><button className={tab==="trades"?"on":""} onClick={()=>setTab("trades")}>CFD 거래</button><button className={tab==="stocks"?"on":""} onClick={()=>setTab("stocks")}>국내주식 거래</button><button className={tab==="ledger"?"on":""} onClick={()=>setTab("ledger")}>잔액 변동</button></div></div><div className="myTable">{tab==="trades"?data.trades.length?<table><thead><tr><th>거래시각</th><th>종목</th><th>방향</th><th>거래금액</th><th>상태 / 결과</th><th>지급금</th></tr></thead><tbody>{data.trades.map(t=><tr key={t.id}><td>{date(t.created_at)}</td><td><b>{t.symbol.replace("USDT","")}</b></td><td>{t.direction==="UP"?"상승":"하락"}</td><td>{won(t.amount_krw)}</td><td>{t.status==="ACTIVE"?"진행 중":t.result||t.status}</td><td>{t.payout_krw===null?"—":won(t.payout_krw)}</td></tr>)}</tbody></table>:<div className="myNoData">거래 내역이 없습니다.</div>:tab==="stocks"?(stockOrders.length?<table><thead><tr><th>체결시각</th><th>종목명</th><th>구분</th><th>수량</th><th>체결가</th><th>거래금액</th><th>상태</th></tr></thead><tbody>{stockOrders.map(o=><tr key={o.id}><td>{date(o.created_at)}</td><td><span className="myStockIdentity"><strong>{stockNames[o.symbol]||o.symbol}</strong>{stockNames[o.symbol]&&<small>{o.symbol}</small>}</span></td><td>{o.side==="BUY"?"매수":"매도"}</td><td>{Number(o.qty).toLocaleString("ko-KR")}주</td><td>{won(Number(o.price_krw))}</td><td>{won(Number(o.gross_krw))}</td><td>{o.status==="INTERNAL_FILLED"?"체결 완료":o.status}</td></tr>)}</tbody></table>:<div className="myNoData">국내주식 거래 내역이 없습니다.</div>):data.ledger.length?<table><thead><tr><th>일시</th><th>내용</th><th>변동금액</th></tr></thead><tbody>{data.ledger.map(x=><tr key={x.id}><td>{date(x.created_at)}</td><td>{ledgerLabel(x.kind,x.delta_krw)}</td><td className={x.delta_krw<0?"negative":"positive"}>{x.delta_krw>0?"+":""}{won(x.delta_krw)}</td></tr>)}</tbody></table>:<div className="myNoData">잔액 변동 내역이 없습니다.</div>}</div>{tab==="stocks"&&<section className="myPositionPanel" aria-label="국내주식 보유 포지션">
 <div className="myPositionHeading"><h3>보유 포지션</h3><span>국내주식 현재 보유 현황</span></div>
 <div className="myPositionTable">
 <table><thead><tr>{["종목","상태","수량","평균 진입가","평가가격","매입금액","평가손익","수익률","거래"].map(h=><th key={h}>{h}</th>)}</tr></thead>
 <tbody>{stockPositions.filter(p=>Number(p.qty)>0).map(p=>{
  const qty=Number(p.qty),cost=Number(p.cost_krw),quote=stockQuotes[p.symbol],marketPrice=quote?.price,hasQuote=Number.isFinite(marketPrice)&&Number(marketPrice)>0;
  const pnl=hasQuote?marketPrice!*qty-cost:null,rate=pnl!==null&&cost>0?pnl/cost*100:null;
  const name=stockNames[p.symbol]||quote?.name||p.symbol;
  const sellable=Number(p.sellable_qty??p.qty);
  return <tr key={p.symbol}><td><span className="myStockIdentity"><strong>{name}</strong><small>{p.symbol}</small></span></td>
   <td><span className="myHoldingStatus">보유 중</span></td><td>{qty.toLocaleString("ko-KR")}주</td>
   <td>{qty>0?(cost/qty).toLocaleString("ko-KR",{maximumFractionDigits:2})+"원":"—"}</td>
   <td>{hasQuote?won(marketPrice!):"조회 중"}</td><td>{won(cost)}</td>
   <td className={pnl===null?"":pnl>0?"myPnlGain":pnl<0?"myPnlLoss":""}>{pnl===null?"—":(pnl>0?"+":"")+won(pnl)}</td>
   <td className={rate===null?"":rate>0?"myPnlGain":rate<0?"myPnlLoss":""}>{rate===null?"—":(rate>0?"+":"")+rate.toFixed(2)+"%"}</td>
   <td><Link className={"mySellPosition"+(sellable<=0?" disabled":"")} href={sellable>0?"/stock?stock="+encodeURIComponent(p.symbol)+"&side=sell&name="+encodeURIComponent(name):"#"} onClick={e=>{if(sellable<=0)e.preventDefault()}}>{sellable>0?"매도":"매도 제한"}</Link></td></tr>
 })}
 </tbody></table></div>
 {stockPositions.filter(p=>Number(p.qty)>0).length===0&&<p className="myPositionEmpty">{stockPositionError||"현재 보유 중인 국내주식이 없습니다."}</p>}
 {stockPositionError&&stockPositions.length>0&&<p className="myPositionEmpty">{stockPositionError}</p>}
 </section>}<div className="fundingHistory"><h3>입출금 신청 내역</h3>{fundingHistory.length===0?<p>신청 내역이 없습니다.</p>:fundingHistory.slice(0,10).map(x=><div key={x.id}><span>{x.kind==="DEPOSIT"?"입금":"출금"} · {won(x.amount_krw)}</span><b>{x.status==="PENDING"?"확인 대기":x.status==="APPROVED"?"승인":"거절"}</b>{x.partner_reply&&<p style={{width:"100%",fontSize:12,color:"#395779",marginTop:7}}>담당자 안내: {x.partner_reply}</p>}</div>)}</div></section><aside className="myPanel myProfile"><div className="myPanelTitle"><div><h2>마이페이지</h2><p>회원 및 등록 계좌정보</p></div><UserRound size={18}/></div><div className="myProfileBody"><div className="myMember"><span className="myMemberAvatar">{data.account.username.slice(0,1).toUpperCase()}</span><div><strong>{data.account.name||data.account.username}</strong><small>@{data.account.username}</small></div></div><h3>계정정보</h3><dl><dt>아이디</dt><dd>{data.account.username}</dd><dt>이름 (실명)</dt><dd>{data.account.name||"—"}</dd><dt>가입일</dt><dd>{data.account.joinedAt?date(data.account.joinedAt):"—"}</dd><dt>추천인</dt><dd>{data.account.referral||"없음"}</dd></dl><h3>등록 계좌</h3><dl><dt>은행</dt><dd>{data.account.bank||"—"}</dd><dt>계좌번호</dt><dd>{data.account.accountMasked||"—"}</dd><dt>예금주</dt><dd>{data.account.accountHolder||"—"}</dd></dl><p className="myNote">보안을 위해 계좌번호 일부만 표시합니다. 계좌정보 변경 및 입출금 신청은 확인 절차를 거칠 수 있습니다.</p><button className="myLogout" type="button" onClick={()=>{setPasswordOpen(true);setPasswordMessage("")}}><ShieldCheck size={16}/> 비밀번호 변경</button><button className="myLogout" onClick={logout}><LogOut size={16}/> 로그아웃</button></div></aside></div></>}</main>{passwordOpen&&<div role="dialog" aria-modal="true" aria-label="비밀번호 변경" style={{position:"fixed",inset:0,zIndex:200,background:"rgba(12,20,34,.65)",display:"flex",alignItems:"center",justifyContent:"center",padding:16}} onClick={()=>setPasswordOpen(false)}><section onClick={e=>e.stopPropagation()} style={{background:"#fff",color:"#192333",borderRadius:14,padding:24,width:"min(100%,440px)",boxShadow:"0 16px 60px #0003"}}>
<div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><h2 style={{margin:0,fontSize:21}}>비밀번호 변경</h2><button type="button" onClick={()=>setPasswordOpen(false)} aria-label="닫기"><X size={19}/></button></div>
<p style={{fontSize:13,color:"#64748b"}}>현재 비밀번호 확인 후 새 비밀번호로 변경할 수 있습니다.</p>
<div style={{display:"grid",gap:12}}>
<input type="password" autoComplete="current-password" aria-label="현재 비밀번호" placeholder="현재 비밀번호" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)} style={{padding:13,border:"1px solid #cbd5e1",borderRadius:8}}/>
<input type="password" autoComplete="new-password" aria-label="새 비밀번호" placeholder="새 비밀번호" value={newPassword} onChange={e=>setNewPassword(e.target.value)} style={{padding:13,border:"1px solid #cbd5e1",borderRadius:8}}/>
<input type="password" autoComplete="new-password" aria-label="새 비밀번호 확인" placeholder="새 비밀번호 확인" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} style={{padding:13,border:"1px solid #cbd5e1",borderRadius:8}}/>
<small>영문·숫자·특수문자 포함 12자 이상</small>
{passwordMessage&&<p role="alert" style={{color:"#bf2032"}}>{passwordMessage}</p>}
<button type="button" disabled={passwordBusy} onClick={changePassword} style={{background:"#bf2032",color:"white",borderRadius:8,padding:13,border:0,fontWeight:700}}>{passwordBusy?"변경 중...":"새 비밀번호 저장"}</button></div></section></div>}</div>
}