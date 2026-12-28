"use client";
import MemberHeader from "@/components/MemberHeader";
import CfdHistoryChart from "@/components/CfdHistoryChart";
import {getCfdRound,type RoundDuration} from "@/lib/cfd-round";
import CfdShareCard from "@/components/CfdShareCard";
import ProfileShortcut from "@/components/ProfileShortcut";
import Link from "next/link";
import Script from "next/script";
import {useEffect,useRef,useState} from "react";
import {ArrowLeft,TrendingUp,TrendingDown,Clock3,Wallet,RefreshCw} from "lucide-react";
import "./style.css";
type Coin={symbol:string;base:string;price:number;change:number};
type Trade={id:string;symbol:string;side:"UP"|"DOWN";duration:30|1|3|5;amount:number;startPrice:number;startAt:number;endAt:number;endPrice?:number;result?:"WIN"|"LOSS"|"DRAW"|"VOID";payout?:number};
const initial:Coin[]=["BTCUSDT","ETHUSDT","SOLUSDT","XRPUSDT","BNBUSDT","DOGEUSDT"].map(symbol=>({symbol,base:symbol.replace("USDT",""),price:0,change:0}));
const extras=[{symbol:"XAUUSD",base:"GOLD",tv:"OANDA:XAUUSD"}];
const nasdaqSymbol="NQ";
const fmt=(n:number,max=2)=>Number.isFinite(n)?n.toLocaleString("ko-KR",{maximumFractionDigits:max}):"—";

export default function CfdPage(){
 const settling=useRef(new Set<string>());const [shareId,setShareId]=useState<string|null>(null);const [coins,setCoins]=useState(initial),[symbol,setSymbol]=useState("BTCUSDT"),[duration,setDuration]=useState<RoundDuration>(3);
 const [nasdaqQuote,setNasdaqQuote]=useState<{price:number;quoteAvailable:boolean;tradeEnabled:boolean;change:number|null}>({price:0,quoteAvailable:false,tradeEnabled:false,change:null});
 const [metalRates,setMetalRates]=useState<Record<string,number|null>>({});const [metalQuotes,setMetalQuotes]=useState<Record<string,{price:number;available:boolean;tradeEnabled:boolean;reason?:string}>>({});
 const [amount,setAmount]=useState("10000"),[balance,setBalance]=useState(0),[trades,setTrades]=useState<Trade[]>([]);
 const [roundResults,setRoundResults]=useState<{id:string;round:number;day:string;endsAt:number;outcome:"UP"|"DOWN"|"VOID"|null;status:string}[]>([]);const [roundResultsLoading,setRoundResultsLoading]=useState(true);
 const [now,setNow]=useState(Date.now()),[message,setMessage]=useState(""),[feed,setFeed]=useState("연결 중"),[ready,setReady]=useState(false),[tvReady,setTvReady]=useState(false),[view,setView]=useState<"active"|"history">("active");
 const orderInFlight=useRef(false);const [orderBusy,setOrderBusy]=useState(false);
 const [acceptedOrder,setAcceptedOrder]=useState<{id:string;symbol:string;side:"UP"|"DOWN";duration:number;amount:number;round:number}|null>(null);
 const currentRound=getCfdRound(now,duration);const secondsLeft=Math.ceil(currentRound.remainingMs/1000);const roundOpen=secondsLeft>10;const formatKst=(ms:number)=>new Date(ms+9*3600000).toISOString().slice(11,19);const extra=extras.find(x=>x.symbol===symbol);const isNasdaq=symbol===nasdaqSymbol;const selected=coins.find(c=>c.symbol===symbol)||coins[0];const price=isNasdaq?nasdaqQuote.price:extra?(metalQuotes[symbol]?.price||0):selected.price;
 const refresh=async()=>{try{const r=await fetch("/api/cfd/orders",{cache:"no-store"});const j=await r.json();if(!r.ok){setFeed(r.status===401?"로그인 필요":"계좌 조회 대기");setReady(false);return}setBalance(j.balance||0);setTrades(j.trades||[]);setReady(true)}catch{setReady(false)}};
 useEffect(()=>{void refresh();const id=setInterval(()=>void refresh(),3000);return()=>clearInterval(id)},[]);
 useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t)},[]);
 useEffect(()=>{
  let cancelled=false,busy=false;
  setRoundResults([]);setRoundResultsLoading(true);
  const load=async()=>{
   if(cancelled||busy)return;busy=true;
   try{
    const p=new URLSearchParams({symbol,duration:String(duration)});
    const res=await fetch("/api/cfd/round-results?"+p,{cache:"no-store"});
    if(!res.ok)throw Error("ROUND_HISTORY_UNAVAILABLE");
    const data=await res.json();
    if(!cancelled){setRoundResults(Array.isArray(data.rounds)?data.rounds:[]);setRoundResultsLoading(false)}
   }catch{if(!cancelled)setRoundResultsLoading(false)}
   finally{busy=false}
  };
  void load();const timer=setInterval(()=>{if(document.visibilityState==="visible")void load()},10000);
  return()=>{cancelled=true;clearInterval(timer)};
 },[symbol,duration]);

 useEffect(()=>{let dead=false;const get=async()=>{try{const r=await fetch("/api/crypto/markets",{cache:"no-store"});if(!r.ok)throw Error("price service unavailable");const j=await r.json();if(dead)return;const map=new Map<string,Coin>(((j.markets||[]) as Coin[]).map((x:Coin):[string,Coin]=>[x.symbol,x]));setCoins(old=>old.map(c=>map.get(c.symbol)||c));setFeed("시세 연결됨")}catch{if(!dead)setFeed("시세 연결 대기")}};get();const timer=setInterval(get,5000);return()=>{dead=true;clearInterval(timer)}},[]);
 useEffect(()=>{let cancelled=false;const load=async()=>{try{const r=await fetch("/api/commodities/markets",{cache:"no-store"});if(!r.ok)throw Error("unavailable");const data=await r.json();if(!cancelled)setMetalRates(data.rates||{})}catch{if(!cancelled)setMetalRates({})}};void load();const id=setInterval(load,60000);return()=>{cancelled=true;clearInterval(id)}},[]);
 useEffect(()=>{let dead=false;const load=async()=>{try{const r=await fetch("/api/futures/nasdaq/quote",{cache:"no-store"});const j=await r.json();if(!dead)setNasdaqQuote(previous=>({price:r.ok&&Number(j.price)>0?Number(j.price):previous.price,quoteAvailable:!!j.quoteAvailable||previous.price>0,tradeEnabled:r.ok&&!!j.tradeEnabled,change:r.ok&&typeof j.change==="number"&&Number.isFinite(j.change)?j.change:previous.change}))}catch{if(!dead)setNasdaqQuote(previous=>({...previous,tradeEnabled:false}))}};void load();const id=setInterval(load,15000);return()=>{dead=true;clearInterval(id)}},[]);
 useEffect(()=>{let dead=false;const load=async()=>{try{const r=await fetch("/api/commodities/health",{cache:"no-store"});const d=await r.json();if(!dead)setMetalQuotes(Object.fromEntries((d.statuses||[]).map((x:{symbol:string;price?:number;quoteAvailable:boolean;tradeEnabled:boolean;reason?:string})=>[x.symbol,{price:x.price||0,available:x.quoteAvailable,tradeEnabled:x.tradeEnabled,reason:x.reason}])))}catch{}};void load();const id=setInterval(load,15000);return()=>{dead=true;clearInterval(id)}},[]);
 useEffect(()=>{if(!tvReady||!extra)return;const node=document.getElementById("tv_crypto_chart");if(!node)return;node.replaceChildren();const tv=(window as Window & {TradingView?:{widget:new(o:Record<string,unknown>)=>unknown}}).TradingView;if(!tv?.widget)return;new tv.widget({autosize:true,symbol:extra?extra.tv:"BINANCE:"+symbol,interval:"1",timezone:"Asia/Seoul",theme:"light",style:"1",locale:"kr",enable_publishing:false,hide_top_toolbar:false,save_image:false,container_id:"tv_crypto_chart",allow_symbol_change:false,withdateranges:true});},[symbol,tvReady,extra?.tv]);
 const start=async(orderSide:"UP"|"DOWN")=>{
  if(orderInFlight.current)return;
  if(isNasdaq&&!nasdaqQuote.tradeEnabled){setMessage("현재 나스닥 거래를 이용할 수 없습니다.");return}
  if(!roundOpen){setMessage("현재 회차 주문 접수가 마감되었습니다. 다음 회차에 주문해 주세요.");return}
  if(extra&&!metalQuotes[symbol]?.tradeEnabled){setMessage("현재 골드 거래를 이용할 수 없습니다. 잠시 후 다시 확인해 주세요.");return}
  const raw=amount.trim();
  if(!/^[1-9]\d{0,10}$/.test(raw)){setMessage("주문금액은 정수 원화 금액으로 입력하세요.");return}
  const a=Number(raw);
  if(!ready){setMessage("로그인 후 이용할 수 있습니다.");return}
  if(!Number.isSafeInteger(a)||a<1000||a>balance){setMessage("주문금액은 1,000원 이상이며 가용 잔고 이하로 입력하세요.");return}
  orderInFlight.current=true;setOrderBusy(true);setMessage("");
  const requestId=crypto.randomUUID(),orderedSymbol=symbol,orderedDuration=duration,orderedRound=currentRound.round;
  try{
   const r=await fetch("/api/cfd/orders",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({symbol:orderedSymbol,side:orderSide,duration:orderedDuration,amount:a,requestedAmountKrw:raw,requestId})});
   const j=await r.json();
   if(!r.ok){setMessage(j.error==="INSUFFICIENT_KRW_BALANCE"?"원화 잔고가 부족합니다.":j.error==="LOGIN_REQUIRED"?"로그인이 필요합니다.":j.message||"주문을 처리하지 못했습니다: "+j.error);return}
   if(r.status!==201||typeof j.orderId!=="string"||!j.orderId){setMessage("거래 접수 여부를 확인할 수 없습니다. 거래 내역을 확인해 주세요.");void refresh();return}
   if(j.refreshRequired){void refresh()}else{setBalance(j.balance);setTrades(j.trades||[])}
   setAcceptedOrder({id:j.orderId,symbol:orderedSymbol,side:orderSide,duration:orderedDuration,amount:a,round:orderedRound});
  }catch{setMessage("네트워크 문제로 주문 접수 여부가 불확실합니다. 중복 주문하지 말고 거래 내역을 먼저 확인해 주세요.");void refresh()}
  finally{orderInFlight.current=false;setOrderBusy(false)}
 };
 const [latestOutcome,setLatestOutcome]=useState<Trade|null>(null);
 const observedOutcomes=useRef<Set<string>|null>(null);
 const acknowledgedOutcomes=useRef<Set<string>>(new Set());
 const outcomeStorageKey="jay-sol:cfd:acknowledged-outcomes:v1";
 useEffect(()=>{
  if(!ready)return;
  const settled=trades.filter(t=>Boolean(t.result));
  if(observedOutcomes.current===null){
   try{const stored=JSON.parse(localStorage.getItem(outcomeStorageKey)||"[]");if(Array.isArray(stored))acknowledgedOutcomes.current=new Set(stored.filter((id):id is string=>typeof id==="string"))}catch{}
   observedOutcomes.current=new Set(settled.map(t=>t.id));return;
  }
  const arrived=settled.find(t=>!observedOutcomes.current?.has(t.id)&&!acknowledgedOutcomes.current.has(t.id));
  for(const item of settled)observedOutcomes.current.add(item.id);
  if(arrived)setLatestOutcome(arrived);
 },[trades,ready]);
 function closeOutcome(){
  if(latestOutcome){
   acknowledgedOutcomes.current.add(latestOutcome.id);
   try{localStorage.setItem(outcomeStorageKey,JSON.stringify(Array.from(acknowledgedOutcomes.current).slice(-500)))}catch{}
  }
  setLatestOutcome(null);
 }
 useEffect(()=>{if(!latestOutcome)return;const timer=setTimeout(()=>setLatestOutcome(null),7000);return()=>clearTimeout(timer)},[latestOutcome?.id]);
 const outcomeSymbol=(value:string)=>/^NQ[FGHJKMNQUVXZ][0-9]{1,2}$/.test(value)||value==="NQ"?"NASDAQ":value==="XAUUSD"?"GOLD":value==="BTCUSDT"?"BTC":value.replace(/USDT$/,"");
 const outcomeRound=(trade:Trade)=>[3,5].includes(trade.duration)&&Number.isFinite(trade.endAt)?getCfdRound(trade.endAt-1,trade.duration as RoundDuration).round+"회차":"거래 내역";
 const outcomeLabel=(result:string|undefined)=>result==="WIN"?"수익":result==="LOSS"?"손실":result==="DRAW"?"원금 반환":result==="VOID"?"거래 취소":"정산 중";
 const active=trades.filter(t=>!t.result),history=trades.filter(t=>t.result);
 // Expired orders remain active in storage only while awaiting a verified market candle. Show settlement status rather than a fake zero-second running trade.
 return <div className="ct"><Script src="https://s3.tradingview.com/tv.js" strategy="afterInteractive" onReady={()=>setTvReady(true)}/><MemberHeader/><main><div className="cfdWorkspaceBanner"><strong>거래 안내</strong><span>국내주식과 CFD를 하나의 화면에서</span></div><Link href="/" className="back"><ArrowLeft size={14}/> 주식 거래 화면으로</Link><div className="headline"><div><h1>CFD 거래</h1><p>상승·하락 선택형 3분 / 5분 고정 회차 거래 · 한국시간 00:00 기준</p></div><div className="wallet"><Wallet size={17}/> 원화 가용 잔고 <strong>₩{fmt(balance,0)}</strong></div></div><div className="columns"><section className="panel chart"><div className="heading"><b>{isNasdaq?"NASDAQ":extra?extra.base:(selected.base+"/USDT")}</b><span>{isNasdaq?(nasdaqQuote.tradeEnabled?"거래 가능":"거래 대기"):extra?(metalQuotes[symbol]?.tradeEnabled?"거래 가능":"거래 대기"):(selected.price>0?"거래 가능":"거래 대기")}</span></div><div className="coinSelect">{coins.map(c=><button key={c.symbol} className={c.symbol===symbol?"chosen":""} onClick={()=>setSymbol(c.symbol)}>{c.base}<small className={c.change>=0?"red":"blue"}>{c.price?fmt(c.change)+"%":"대기"}</small></button>)}{extras.map(x=><button key={x.symbol} className={symbol===x.symbol?"chosen":""} onClick={()=>{setSymbol(x.symbol);setMessage("")}}>{x.base}<small title="상품 선물 시세 기준 참고 등락률로 차트의 현물 가격과 차이가 있을 수 있습니다." className={metalRates[x.symbol]==null?"":metalRates[x.symbol]!>=0?"red":"blue"}>{metalRates[x.symbol]==null?"—":(metalRates[x.symbol]!>=0?"+":"")+fmt(metalRates[x.symbol]!,2)+"%"}</small></button>)}</div><div className="chartBody"><h2>{price?fmt(price,6):"시세 수신 중"} <small>{extra||isNasdaq?"USD":"USDT"}</small></h2>{extra?<div id="tv_crypto_chart" className="tvWidget">{!tvReady&&<div className="empty">TradingView 골드 차트를 불러오고 있습니다.</div>}</div>:<CfdHistoryChart symbol={symbol}/>}</div></section><div className="cfdTradeSidebar"><section className="panel form"><div className="heading"><b>CFD 거래</b><button type="button" className="cfdRecordJump" onClick={()=>{setView("active");document.getElementById("cfd-trade-records")?.scrollIntoView({behavior:"smooth",block:"start"})}}>거래 내역</button></div><div className="fields"><label>회차 시간</label><div className="choice cfdDurations">{([3,5] as const).map(x=><button className={duration===x?"active time":"time"} onClick={()=>setDuration(x)} key={x}><Clock3 size={16}/>{x}분</button>)}</div><div className="cfdRoundInfo" role="status"><strong>{duration}분 · {currentRound.round}회차</strong><div>진행 {formatKst(currentRound.startsAt)} ~ {formatKst(currentRound.endsAt)} (KST)</div><div>회차 마감까지 <b>{Math.floor(secondsLeft/60).toString().padStart(2,"0")}:{(secondsLeft%60).toString().padStart(2,"0")}</b>{roundOpen?"":" · 주문 접수 마감"}</div></div><label htmlFor="amount">거래금액 (원)</label><div className="amount"><input id="amount" inputMode="numeric" value={amount} onChange={e=>setAmount(e.target.value.replace(/\D/g,"").slice(0,11))}/><span>원</span></div><div className="quick">{[10000,50000,100000,500000].map(x=><button onClick={()=>setAmount(String(x))} key={x}>{x}</button>)}</div><div className="info"><div><span>WIN 지급액 (예시)</span><strong>₩{fmt(Math.floor(Number(amount||0)*1.95),0)}</strong></div><div><span>승리 순수익률</span><strong>+95%</strong></div><div><span>LOSS</span><strong>거래금액 손실</strong></div></div><div className="cfdOrderActions"><button type="button" className="submit submitUp" onClick={()=>void start("UP")} disabled={orderBusy||!ready||!roundOpen||(!extra&&price<=0)}>상승</button><button type="button" className="submit submitDown" onClick={()=>void start("DOWN")} disabled={orderBusy||!ready||!roundOpen||(!extra&&price<=0)}>하락</button></div><p className="help">주문 가능 여부는 상품별 시세와 거래 조건에 따라 달라질 수 있습니다.</p>{message&&<div role="status" className="message">{message}</div>}</div></section><section className="panel cfdRoundResults" aria-label="최근 거래결과"><div className="heading"><b><RefreshCw size={14}/> 거래결과</b><span>최근 50회차 · {isNasdaq?"NASDAQ":extra?"GOLD":selected.base} {duration}분</span></div><div className="cfdRoundResultsScroll">{roundResults.length===0?<div className="cfdRoundResultEmpty">{roundResultsLoading?"거래결과 불러오는 중":"거래결과를 확인할 수 없습니다."}</div>:roundResults.map(r=><div className="cfdRoundResultRow" key={r.id}><span className="cfdRoundResultNumber">#{r.round}회차 <small>{new Date(r.endsAt+9*3600000).toISOString().slice(11,16)}</small></span><span className={"cfdRoundResultBadge "+(r.outcome==="UP"?"long":r.outcome==="DOWN"?"short":"pending")}>{r.outcome==="UP"?"↗ Long":r.outcome==="DOWN"?"↘ Short":r.outcome==="VOID"?"무효":"확인 중"}</span></div>)}</div></section></div></div><section id="cfd-trade-records" className="panel records"><div className="heading"><b>거래 내역</b><div className="recordTabs"><button className={view==="active"?"active":""} onClick={()=>setView("active")}>진행 중 ({active.length})</button><button className={view==="history"?"active":""} onClick={()=>setView("history")}>완료 ({history.length})</button></div></div>{(view==="active"?active:history).length===0?<div className="empty">{view==="active"?"진행 중인 거래가 없습니다.":"완료된 거래가 없습니다."}</div>:<div className="table"><table><thead><tr><th>종목</th><th>방향</th><th>거래금액</th><th>진입가</th><th>거래시간</th>{view==="active"&&<th>남은 시간</th>}<th>결과</th></tr></thead><tbody>{(view==="active"?active:history).map(t=><tr key={t.id}><td>{/^NQ[FGHJKMNQUVXZ][0-9]{1,2}$/.test(t.symbol)?"NASDAQ":t.symbol}</td><td className={t.side==="UP"?"red":"blue"}>{t.side==="UP"?"상승":"하락"}</td><td>₩{fmt(t.amount,0)}</td><td>{fmt(t.startPrice,6)}</td><td>{t.duration===30?"30초":t.duration+"분"}{(t.duration===3||t.duration===5)&&t.endAt%(t.duration*60000)===0&&<small style={{display:"block",color:"#8290a3",marginTop:3}}>{getCfdRound(t.endAt-1,t.duration).round}회차 · {formatKst(t.endAt)} 마감</small>}</td>{view==="active"&&<td>{t.endAt<=now?"—":Math.max(0,Math.ceil((t.endAt-now)/1000))+"초"}</td>}<td>{t.result?outcomeLabel(t.result):(t.endAt<=now?"정산 중":"진행 중")}{t.result&&" · "+"₩"+fmt(t.payout||0,0)}{view==="history"&&<button type="button" onClick={()=>setShareId(t.id)} style={{display:"block",marginTop:7,padding:"7px 10px",border:"1px solid #3468ba",borderRadius:7,color:"#3468ba",background:"#fff",whiteSpace:"nowrap"}}>거래결과 카드</button>}</td></tr>)}</tbody></table></div>}</section></main>{acceptedOrder&&<div className="cfdOrderAcceptedBackdrop" role="presentation"><section className="cfdOrderAcceptedDialog" role="alertdialog" aria-modal="true" aria-labelledby="cfd-order-accepted-title" aria-describedby="cfd-order-accepted-description"><div className="cfdOrderAcceptedCheck" aria-hidden="true">✓</div><h2 id="cfd-order-accepted-title">거래가 체결되었습니다</h2><p id="cfd-order-accepted-description">주문이 정상 접수되어 진행 중입니다. 거래 내역에서 상태를 확인할 수 있습니다.</p><div className="cfdOrderAcceptedDetails"><div><span>거래 종목</span><strong>{acceptedOrder.symbol==="XAUUSD"?"GOLD":acceptedOrder.symbol.replace(/USDT$/,"")}</strong></div><div><span>거래 방향</span><strong className={acceptedOrder.side==="UP"?"up":"down"}>{acceptedOrder.side==="UP"?"상승":"하락"}</strong></div><div><span>거래 회차</span><strong>{acceptedOrder.duration}분 · {acceptedOrder.round}회차</strong></div><div><span>주문 금액</span><strong>₩{fmt(acceptedOrder.amount,0)}</strong></div></div><div className="cfdOrderAcceptedActions"><button type="button" onClick={()=>setAcceptedOrder(null)}>확인</button><button type="button" onClick={()=>{setAcceptedOrder(null);setView("active");setTimeout(()=>document.getElementById("cfd-trade-records")?.scrollIntoView({behavior:"smooth",block:"start"}),0)}}>거래 내역 보기</button></div></section></div>}{latestOutcome&&<div className="cfdOutcomeBackdrop" role="presentation"><section className={"cfdOutcomeCard "+(latestOutcome.result==="WIN"?"win":latestOutcome.result==="LOSS"?"loss":"neutral")} role="alertdialog" aria-live="assertive" aria-label="거래 결과" aria-modal="true"><button type="button" className="cfdOutcomeClose" onClick={closeOutcome} aria-label="결과 닫기">×</button><div className="cfdOutcomeIcon" aria-hidden="true">{latestOutcome.result==="WIN"?<span className="cfdOutcomeIconSuccess">✓</span>:latestOutcome.result==="LOSS"?<span className="cfdOutcomeIconFailure">×</span>:<span>✓</span>}</div>
 <h2>{latestOutcome.result==="WIN"?"수익 실현":latestOutcome.result==="LOSS"?"손실 발생":outcomeLabel(latestOutcome.result)}</h2>
 <p className="cfdOutcomeExplanation">{latestOutcome.result==="WIN"||latestOutcome.result==="LOSS"?"결과 값이 정상 반영되었습니다.":"거래 결과가 반영되었습니다."}</p>
 <strong className="cfdOutcomeAmount">{latestOutcome.payout!==undefined?(latestOutcome.payout-latestOutcome.amount>0?"+":"")+fmt(latestOutcome.payout-latestOutcome.amount,0)+" 원":"정산 완료"}</strong>
 <div className="cfdOutcomeDetails">
  <div><span>방향</span><strong className={latestOutcome.side==="UP"?"cfdOutcomeDirectionUp":"cfdOutcomeDirectionDown"}>{latestOutcome.side==="UP"?"▲ 매수":"▼ 매도"}</strong></div>
  <div><span>주문 금액</span><strong>{fmt(latestOutcome.amount,0)} 원</strong></div>
  <div><span>거래 회차</span><strong>{outcomeSymbol(latestOutcome.symbol)} {latestOutcome.duration}분 {outcomeRound(latestOutcome)}</strong></div>
 </div>
 <button type="button" className="cfdOutcomeOk" onClick={closeOutcome}>확인</button></section></div>}{shareId&&<CfdShareCard id={shareId} close={()=>setShareId(null)}/>}</div>;
}