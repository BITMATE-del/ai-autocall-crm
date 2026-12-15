"use client";
import {useStockNames} from "@/lib/use-stock-names";
import {useEffect,useRef,useState} from "react";
type Member={id:string;username:string;legal_name:string|null;balance:string;holding:null|{qty:string;cost_krw:string;locked_qty:string}};
type History={id:string;user_id:string;username:string;legal_name:string|null;symbol:string;side:string;qty:string;price_krw:string;gross_krw:string;created_at:string;displayed_fill_at:string;specified_price_krw:string|null;specified_fill_at:string|null;reason:string;admin_username:string};
type Quote={price:number;asOf:string;marketStatus:string;provider:string};
type Result={members:Member[];history:History[];quote:Quote|null;quoteError:string|null;enabled:boolean};
const field={border:"1px solid #cbd5e1",borderRadius:8,padding:"11px 13px",width:"100%",background:"#fff",color:"#162339",fontSize:14};
const button={padding:"10px 16px",border:"1px solid #a5b9d8",borderRadius:8,background:"#fff",color:"#1e477a",fontWeight:700,cursor:"pointer"};
const money=(n:number|string)=>Number(n||0).toLocaleString("ko-KR");
const when=(x:string)=>new Date(x).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"});
const normalizeStockCode=(value:string)=>value.normalize("NFKC").trim().toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,6);
const validStockCode=(value:string)=>/^[A-Z0-9]{6}$/.test(value);
type QuantityMode="SHARES"|"PERCENT"|"AMOUNT";
type OrderPlan={member:Member;qty:number;gross:number;price:number;error?:string};
function calculatePlan(member:Member,side:"BUY"|"SELL",mode:QuantityMode,input:string,price:number):OrderPlan{
 const sellable=Math.max(0,Number(member.holding?.qty||0)-Number(member.holding?.locked_qty||0));
 const balance=Math.max(0,Number(member.balance||0));
 const n=Number(input);
 let qty=0;
 if(!(Number.isFinite(price)&&price>0&&Number.isSafeInteger(price)))return {member,qty:0,gross:0,price,error:"유효한 체결 단가가 없습니다."};
 if(mode==="SHARES")qty=n;
 else if(mode==="PERCENT")qty=side==="BUY"?Math.floor((balance*n/100)/price):Math.floor(sellable*n/100);
 else qty=Math.floor(n/price);
 const gross=qty*price;
 let error="";
 if(!Number.isSafeInteger(n)||n<=0||(mode==="PERCENT"&&n>100))error="입력값을 확인해 주세요.";
 else if(!Number.isSafeInteger(qty)||qty<1)error="최소 1주 이상 체결 가능한 금액·비중이 필요합니다.";
 else if(qty>999999)error="회원별 최대 999,999주를 초과했습니다.";
 else if(!Number.isSafeInteger(gross)||gross>10000000000)error="회원별 거래금액은 최대 100억원입니다.";
 else if(side==="BUY"&&gross>balance)error="회원 원화 잔액 부족";
 else if(side==="SELL"&&qty>sellable)error="회원 매도 가능 수량 부족";
 return {member,qty,gross,price,...(error?{error}:{})};
}
export default function StockExecutions({scope="admin"}:{scope?:"admin"|"partner"}){
 const api="/api/"+scope+"/stock-executions";
 const [search,setSearch]=useState(""),[symbol,setSymbol]=useState("005930"),[symbolQuery,setSymbolQuery]=useState("005930"),[symbolMatches,setSymbolMatches]=useState<{code:string;name:string;market:string}[]>([]),[symbolSearching,setSymbolSearching]=useState(false),[symbolSearchError,setSymbolSearchError]=useState(""),[side,setSide]=useState<"BUY"|"SELL">("BUY"),[qty,setQty]=useState("1"),[quantityMode,setQuantityMode]=useState<QuantityMode>("SHARES"),[percent,setPercent]=useState("10"),[amountKrw,setAmountKrw]=useState("100000"),[reason,setReason]=useState(""),[selectedMembers,setSelectedMembers]=useState<Member[]>([]);
 const [priceMode,setPriceMode]=useState<"QUOTE"|"CUSTOM">("QUOTE"),[manualPrice,setManualPrice]=useState(""),[timeMode,setTimeMode]=useState<"NOW"|"CUSTOM">("NOW"),[manualTime,setManualTime]=useState("");
 const [data,setData]=useState<Result>({members:[],history:[],quote:null,quoteError:null,enabled:false}),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [outcomes,setOutcomes]=useState<{id:string;name:string;ok:boolean;detail:string}[]>([]);
 const orderIds=useRef<Record<string,string>>({});
 const pendingPlans=useRef<Record<string,{clientOrderId:string;qty:number}>>({});
 async function load(q=search,code=symbol,signal?:AbortSignal){setLoading(true);try{
  const r=await fetch(api+"?"+new URLSearchParams({q,symbol:code}),{cache:"no-store",signal});
  const j=await r.json();if(!r.ok)throw Error(j.error||"회원 조회 실패");
  if(!signal?.aborted){setData(j);setSelectedMembers(prev=>prev.map(m=>(j.members as Member[]).find(x=>x.id===m.id)||({...m,holding:null})));setError("")}
 }catch(e){if(!signal?.aborted)setError(e instanceof Error?e.message:"회원 조회 실패")}
 finally{if(!signal?.aborted)setLoading(false)}}
 useEffect(()=>{if(!validStockCode(symbol)){setLoading(false);setData(prev=>({...prev,quote:null,quoteError:null}));return}const controller=new AbortController();const handle=setTimeout(()=>{void load(search,symbol,controller.signal)},350);return()=>{clearTimeout(handle);controller.abort()}},[search,symbol]);
 useEffect(()=>{
  const query=symbolQuery.trim();
  if(query.length<2||validStockCode(query)&&query===symbol){setSymbolMatches([]);setSymbolSearching(false);setSymbolSearchError("");return}
  const controller=new AbortController();
  const handle=setTimeout(async()=>{
   setSymbolSearching(true);setSymbolSearchError("");
   try{
    const response=await fetch("/api/stocks/catalog?q="+encodeURIComponent(query),{signal:controller.signal});
    const contentType=response.headers.get("content-type")||"";
    if(!contentType.includes("application/json"))throw Error("종목 검색 서버 연결 오류입니다. 페이지를 새로고침해 주세요.");
    const result=await response.json();
    if(!response.ok)throw Error(result.message||"종목 검색 실패");
    if(!controller.signal.aborted)setSymbolMatches(Array.isArray(result.items)?result.items.slice(0,20):[]);
   }catch(e){if(!controller.signal.aborted){setSymbolMatches([]);setSymbolSearchError(e instanceof Error?e.message:"종목 검색 실패")}}
   finally{if(!controller.signal.aborted)setSymbolSearching(false)}
  },250);
  return()=>{clearTimeout(handle);controller.abort()}
 },[symbolQuery,symbol]);
 const stockNames=useStockNames([symbol,...data.history.map(x=>x.symbol)]);
 const stockLabel=(code:string)=>stockNames[code]?stockNames[code]+" ("+code+")":code;
 const selectedIds=new Set(selectedMembers.map(m=>m.id));
 function choose(member:Member){if(busy)return;setSelectedMembers(prev=>prev.some(m=>m.id===member.id)?prev.filter(m=>m.id!==member.id):prev.length>=50?prev:[...prev,member]);setNotice("");setError("");setOutcomes([])}
 function selectVisible(){if(busy)return;setSelectedMembers(prev=>{const known=new Set(prev.map(m=>m.id));return [...prev,...data.members.filter(m=>!known.has(m.id))].slice(0,50)});setOutcomes([])}
 function clearSelection(){if(busy)return;setSelectedMembers([]);orderIds.current={};setOutcomes([])}
 function orderChange(){setNotice("");setOutcomes([]);orderIds.current={};pendingPlans.current={}}
 const effectivePrice=priceMode==="CUSTOM"?Number(manualPrice):Number(data.quote?.price||0);
 const quantityInput=quantityMode==="SHARES"?qty:quantityMode==="PERCENT"?percent:amountKrw;
 const plans=selectedMembers.map(m=>calculatePlan(m,side,quantityMode,quantityInput,effectivePrice));
 async function submit(){if(busy||selectedMembers.length===0)return;
  const normalizedCode=symbol;
  if(!validStockCode(normalizedCode)){setError("국내주식 종목코드는 영문·숫자 조합 6자리여야 합니다. 현재 입력: "+(symbol||"(없음)"));return}
  if(reason.trim().length<10||reason.trim().length>500){setError("실행 사유를 10~500자로 입력해 주세요.");return}
  if(!data.enabled){setError("내부 거래 기능이 비활성화되어 있습니다.");return}
  if(loading){setError("종목 시세와 회원 보유수량을 조회 중입니다. 조회가 완료되면 다시 확인해 주세요.");return}
  if(priceMode==="QUOTE"&&(!data.quote||data.quote.marketStatus!=="REGULAR_SESSION")){setError("정규장 시세가 확인되지 않아 시세 체결할 수 없습니다.");return}
  const specified=Number(manualPrice);
  if(priceMode==="CUSTOM"&&(!/^\d{1,8}$/.test(manualPrice)||!Number.isSafeInteger(specified)||specified<1||specified>10000000)){setError("지정 단가는 1~10,000,000원 정수로 입력해 주세요.");return}
  if(!/^[1-9]\d*$/.test(quantityInput)||(quantityMode==="PERCENT"&&Number(quantityInput)>100)||(quantityMode==="AMOUNT"&&Number(quantityInput)>10000000000)){setError("수량은 정수, 비중은 1~100%, 금액은 1원~100억원으로 입력해 주세요.");return}
  let selectedTime:string|null=null;
  if(timeMode==="CUSTOM"){const dt=new Date(manualTime);if(!manualTime||!Number.isFinite(dt.getTime())||dt.getTime()<Date.UTC(2020,0,1)||dt.getTime()>Date.now()+60000){setError("표시시각은 2020년 이후부터 현재까지 지정할 수 있습니다.");return}selectedTime=dt.toISOString()}
  const currentPlans=selectedMembers.map(m=>calculatePlan(m,side,quantityMode,quantityInput,effectivePrice));
  const eligible=currentPlans.filter(p=>!p.error),skipped=currentPlans.filter(p=>p.error);
  if(!eligible.length){setOutcomes(skipped.map(p=>({id:p.member.id,name:p.member.username,ok:false,detail:p.error||"체결 불가"})));setError("체결 가능한 회원이 없습니다. 금액·비중과 잔액·보유수량을 확인해 주세요.");return}
  const action=side==="BUY"?"매수":"매도";
  const preview=eligible.slice(0,12).map(p=>p.member.username+" : "+money(p.qty)+"주 / "+money(p.gross)+"원").join("\n");
  const note=quantityMode==="PERCENT"?percent+"% 비중":quantityMode==="AMOUNT"?money(amountKrw)+"원 기준":"수량 "+qty+"주";
  if(!window.confirm("선택 "+selectedMembers.length+"명 중 "+eligible.length+"명 "+action+" 실행\n방식: "+note+"\n종목: "+symbol+"\n체결 단가: "+(priceMode==="CUSTOM"?"관리자 지정":"참고 시세 (실제 주문 시 재확인)")+"\n표시시각: "+(selectedTime?when(selectedTime):"실제 처리시각")+"\n\n회원별 계산 결과\n"+preview+(eligible.length>12?"\n외 "+(eligible.length-12)+"명":"")+"\n\n제외: "+skipped.length+"명\n실제 잔액·보유수량은 회원별 서버에서 다시 확인합니다."))return;
  setBusy(true);setError("");setNotice("");setOutcomes([]);
  const results:{id:string;name:string;ok:boolean;detail:string}[]=skipped.map(p=>({id:p.member.id,name:p.member.username,ok:false,detail:p.error||"체결 불가"}));let next=0;
  const run=async()=>{while(next<eligible.length){
   const p=eligible[next++],m=p.member;
   const pending=pendingPlans.current[m.id]||(pendingPlans.current[m.id]={clientOrderId:crypto.randomUUID(),qty:p.qty});
   const maxGrossKrw=quantityMode==="AMOUNT"?Number(amountKrw):quantityMode==="PERCENT"&&side==="BUY"?Math.floor(Number(m.balance)*Number(percent)/100):undefined;
   try{const r=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({userId:m.id,symbol,side,qty:String(pending.qty),reason:reason.trim(),clientOrderId:pending.clientOrderId,...(maxGrossKrw!==undefined?{maxGrossKrw}:{}),...(priceMode==="CUSTOM"?{manualPriceKrw:specified}:{}),...(selectedTime?{manualFillAt:selectedTime}:{})})});
    const j=await r.json();if(!r.ok)throw Error(j.message||j.error||"체결 실패");
    results.push({id:m.id,name:m.username,ok:true,detail:j.alreadyProcessed?"기존 체결 확인 · 중복 체결 없음":action+" "+pending.qty+"주 · 체결가 "+money(j.priceKrw)+"원 · 총 "+money(j.grossKrw)+"원"});
   }catch(e){results.push({id:m.id,name:m.username,ok:false,detail:e instanceof Error?e.message:"체결 결과 확인 필요"})}
  }};
  try{await Promise.all(Array.from({length:Math.min(3,eligible.length)},()=>run()));
   const success=results.filter(x=>x.ok);setOutcomes(results);setSelectedMembers(prev=>prev.filter(m=>!success.some(s=>s.id===m.id)));
   for(const s of success){delete pendingPlans.current[s.id];delete orderIds.current[s.id]}
   setNotice("처리 완료 "+success.length+"명 · 미처리/확인 필요 "+(results.length-success.length)+"명. 미처리 회원은 재조회 후 재확인해 주세요.");
   await load(search,symbol);
  }finally{setBusy(false)}
 }
 const totalSelected=selectedMembers.length;
 return <main style={{padding:"clamp(14px,3vw,26px)",background:"#f4f6fa",borderRadius:14,color:"#172338",display:"grid",gap:18}}>
  <div><h1 style={{fontSize:24,fontWeight:800,marginBottom:6}}>회원 주식 매수·매도</h1><p style={{fontSize:13,color:"#607188",lineHeight:1.7}}>{scope==="admin"?"본사 관리자 전용":"부본사·영업자 전용 · 담당 회원에 한해 권한 부여 시 이용"} · 회원 계정에 국내주식 매수·매도를 대행합니다. 실제 외부 거래소 주문은 발생하지 않으며, 회원과 동일한 내부 체결 및 잔액·보유 수량 정산 규칙을 적용합니다.</p></div>
  {error&&<div role="alert" style={{background:"#fff1f2",color:"#ad1d37",padding:12,borderRadius:9,overflowWrap:"anywhere"}}>{error}</div>}
  {notice&&<div role="status" style={{background:"#ecfdf5",color:"#166534",padding:12,borderRadius:9}}>{notice}</div>}
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,300px),1fr))",gap:16}}>
   <section style={{background:"#fff",border:"1px solid #dee5f0",borderRadius:12,padding:18,display:"grid",gap:12,alignContent:"start"}}>
    <h2 style={{fontSize:18,fontWeight:750}}>1. 회원 계정 선택</h2>
    <input aria-label="회원 검색" style={field} placeholder="회원 아이디 · 실명 검색" value={search} onChange={e=>setSearch(e.target.value)}/>
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,fontSize:13}}><strong>선택 회원 {totalSelected}명 / 최대 50명</strong><div style={{display:"flex",gap:8}}><button type="button" disabled={busy} onClick={selectVisible} style={{...button,padding:"6px 9px",fontSize:12}}>검색 결과 추가</button><button type="button" disabled={busy} onClick={clearSelection} style={{...button,padding:"6px 9px",fontSize:12}}>전체 해제</button></div></div>
    <div style={{maxHeight:300,overflowY:"auto",border:"1px solid #edf1f7",borderRadius:8}}>
     {data.members.map(m=><button type="button" key={m.id} onClick={()=>choose(m)} disabled={busy} style={{display:"flex",textAlign:"left",gap:8,width:"100%",border:0,borderBottom:"1px solid #edf1f7",background:selectedIds.has(m.id)?"#eaf2ff":"white",padding:12,cursor:"pointer",justifyContent:"space-between",alignItems:"center"}}>
      <span style={{display:"flex",gap:9,alignItems:"center"}}><input type="checkbox" tabIndex={-1} readOnly checked={selectedIds.has(m.id)} style={{width:17,height:17,accentColor:"#275ac1",pointerEvents:"none"}}/><span><strong>{m.legal_name||m.username}</strong><span style={{display:"block",fontSize:12,color:"#64748b"}}>{m.username}</span></span></span><span style={{fontSize:12,color:"#41546f"}}>₩{money(m.balance)}</span>
     </button>)}
     {!data.members.length&&<p style={{padding:14,fontSize:13,color:"#66758c"}}>{loading?"조회 중입니다.":"검색된 회원이 없습니다."}</p>}
    </div>
    {selectedMembers.length>0&&<div style={{fontSize:13,background:"#f3f7fd",padding:13,borderRadius:8,display:"grid",gap:7}}>
     <strong>추가된 회원 {selectedMembers.length}명</strong>
     <div style={{maxHeight:150,overflowY:"auto",display:"grid",gap:6}}>{selectedMembers.map(m=><div key={m.id} style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center"}}><span>{m.legal_name||m.username} ({m.username}) · ₩{money(m.balance)} · 매도가능 {money(Math.max(0,Number(m.holding?.qty||0)-Number(m.holding?.locked_qty||0)))}주</span><button type="button" disabled={busy} onClick={()=>choose(m)} style={{...button,padding:"3px 8px",fontSize:12}}>제외</button></div>)}</div>
    </div>}
   </section>
   <section style={{background:"#fff",border:"1px solid #dee5f0",borderRadius:12,padding:18,display:"grid",gap:13,alignContent:"start"}}>
    <h2 style={{fontSize:18,fontWeight:750}}>2. 주문 정보</h2>
    <div style={{display:"flex",gap:8}}>{(["BUY","SELL"] as const).map(x=><button type="button" key={x} onClick={()=>{setSide(x);orderChange()}} style={{...button,flex:1,background:side===x?(x==="BUY"?"#275ac1":"#b83246"):"#fff",color:side===x?"#fff":"#1f334e"}}>{x==="BUY"?"매수":"매도"}</button>)}</div>
    <div style={{fontSize:13,fontWeight:650}}>
     <label htmlFor="stock-symbol-lookup">국내주식 종목명 · 종목코드 검색</label>
     <input id="stock-symbol-lookup" aria-label="국내주식 종목명 또는 종목코드" autoComplete="off" style={{...field,marginTop:6}} value={symbolQuery} onChange={e=>{const next=e.target.value.slice(0,60);setSymbolQuery(next);setSymbol(validStockCode(next.toUpperCase())?next.toUpperCase():"");setSymbolMatches([]);setData(prev=>({...prev,quote:null,quoteError:null}));orderChange()}} placeholder="예: 삼성전자, Bigwave Robotics, 005930"/>
     {symbolSearching&&<span style={{display:"block",fontSize:12,color:"#64748b",marginTop:5}}>종목 검색 중...</span>}
     {symbolSearchError&&<span role="alert" style={{display:"block",fontSize:12,color:"#a33b48",marginTop:5}}>{symbolSearchError}</span>}
     {symbolMatches.length>0&&<div role="listbox" aria-label="종목 검색 결과" style={{maxHeight:230,overflowY:"auto",border:"1px solid #dee5f0",borderRadius:8,marginTop:6}}>
      {symbolMatches.map(item=><button type="button" role="option" aria-selected={symbol===item.code} key={item.code} disabled={busy} onClick={()=>{setSymbol(item.code.toUpperCase());setSymbolQuery(item.name+" ("+item.code+")");setSymbolMatches([]);setSymbolSearchError("");setData(prev=>({...prev,quote:null,quoteError:null}));orderChange()}} style={{display:"block",width:"100%",background:"#fff",border:0,borderBottom:"1px solid #edf1f7",textAlign:"left",padding:"10px 12px",cursor:"pointer",color:"#1e477a"}}>{item.name} ({item.code}) · {item.market}</button>)}
     </div>}
     <span style={{display:"block",fontSize:12,color:validStockCode(symbol)?"#176942":"#a33b48",marginTop:5}}>{validStockCode(symbol)?"선택 종목: "+stockLabel(symbol)+(loading?" · 조회 중":""): "검색 결과에서 종목을 선택하거나 영문·숫자 6자리 코드를 입력해 주세요."}</span>
    </div>
    <label style={{fontSize:13,fontWeight:650}}>주문 기준<select style={{...field,marginTop:6}} value={quantityMode} onChange={e=>{setQuantityMode(e.target.value as QuantityMode);orderChange()}}><option value="SHARES">수량 (주)</option><option value="PERCENT">비중 (%)</option><option value="AMOUNT">금액 (원)</option></select></label>
    {quantityMode==="SHARES"&&<label style={{fontSize:13,fontWeight:650}}>주문 수량 (주)<input style={{...field,marginTop:6}} inputMode="numeric" value={qty} onChange={e=>{setQty(e.target.value.replace(/\D/g,"").slice(0,6));orderChange()}}/></label>}
    {quantityMode==="PERCENT"&&<label style={{fontSize:13,fontWeight:650}}>체결 비중 (%)<input style={{...field,marginTop:6}} inputMode="numeric" value={percent} onChange={e=>{setPercent(e.target.value.replace(/\D/g,"").slice(0,3));orderChange()}} placeholder="1~100" min={1} max={100}/><span style={{display:"block",fontSize:12,color:"#64748b",marginTop:5}}>{side==="BUY"?"회원별 사용 가능 원화 잔고의 비중":"회원별 현재 종목의 매도 가능 수량 비중"} · 1주 단위 내림</span></label>}
    {quantityMode==="AMOUNT"&&<label style={{fontSize:13,fontWeight:650}}>회원별 거래 목표금액 (원)<input style={{...field,marginTop:6}} inputMode="numeric" value={amountKrw} onChange={e=>{setAmountKrw(e.target.value.replace(/\D/g,"").slice(0,11));orderChange()}} placeholder="예: 100000"/><span style={{display:"block",fontSize:12,color:"#64748b",marginTop:5}}>입력 금액을 체결 단가로 나눈 뒤 1주 단위로 내림</span></label>}
    <label style={{fontSize:13,fontWeight:650}}>체결 단가 방식<select style={{...field,marginTop:6}} value={priceMode} onChange={e=>{setPriceMode(e.target.value as "QUOTE"|"CUSTOM");orderChange()}}><option value="QUOTE">현재 기준 시세</option><option value="CUSTOM">관리자 지정 단가</option></select></label>
    {priceMode==="CUSTOM"&&<label style={{fontSize:13,fontWeight:650}}>지정 체결 단가 (원)<input style={{...field,marginTop:6}} type="number" min="1" max="10000000" step="1" value={manualPrice} onChange={e=>{setManualPrice(e.target.value);orderChange()}} placeholder="예: 65000"/></label>}
    <label style={{fontSize:13,fontWeight:650}}>체결 표시시각<select style={{...field,marginTop:6}} value={timeMode} onChange={e=>{setTimeMode(e.target.value as "NOW"|"CUSTOM");orderChange()}}><option value="NOW">실제 처리시각</option><option value="CUSTOM">관리자 지정시각 (한국시간)</option></select></label>
    {timeMode==="CUSTOM"&&<label style={{fontSize:13,fontWeight:650}}>지정 표시시각 (한국시간)<input style={{...field,marginTop:6}} type="datetime-local" step="1" value={manualTime} onChange={e=>{setManualTime(e.target.value);orderChange()}}/></label>}
    {(priceMode==="CUSTOM"||timeMode==="CUSTOM")&&<p style={{fontSize:12,color:"#7b5261",lineHeight:1.6}}>관리자 지정 거래는 실제 처리시각과 지정값을 구분해 보관합니다. 회원 잔액 및 보유 수량 제한은 그대로 적용됩니다.</p>}
    <div style={{background:"#f3f7fd",borderRadius:9,padding:12,fontSize:13,display:"grid",gap:5}}>
      <span>계산 기준 단가: <strong>{effectivePrice>0?money(effectivePrice)+"원":"조회 중"}</strong></span>
      {priceMode==="QUOTE"&&<span style={{fontSize:12,color:"#64748b"}}>현재 기준 시세 · 실제 체결가는 서버에서 재확인되므로 예상 거래금액과 차이 날 수 있습니다.</span>}
      {priceMode==="CUSTOM"&&<span style={{fontSize:12,color:"#895663"}}>관리자 지정 단가 적용 · 내부 체결</span>}
      {selectedMembers.length>0&&<><strong style={{marginTop:5}}>회원별 예상 체결 ({plans.filter(p=>!p.error).length}명 가능 / {plans.filter(p=>!!p.error).length}명 제외)</strong><div style={{display:"grid",gap:5,maxHeight:165,overflowY:"auto"}}>{plans.map(p=><div key={p.member.id} style={{display:"flex",justifyContent:"space-between",gap:8,color:p.error?"#b83246":"#263e60"}}><span>{p.member.legal_name||p.member.username}</span><span style={{textAlign:"right"}}>{p.error||money(p.qty)+"주 · "+money(p.gross)+"원"}</span></div>)}</div></>}
    </div>
    <label style={{fontSize:13,fontWeight:650}}>관리자 처리 사유 (필수 · 10자 이상)<textarea rows={3} maxLength={500} style={{...field,marginTop:6,resize:"vertical"}} placeholder="체결 실패 원인, 회원의 주문 요청 근거, 확인 내역 등을 구체적으로 입력" value={reason} onChange={e=>setReason(e.target.value)}/></label>
    <button type="button" disabled={busy||!validStockCode(symbol)||!totalSelected||!data.enabled||(priceMode==="QUOTE"&&(!data.quote||data.quote.marketStatus!=="REGULAR_SESSION"))} onClick={()=>void submit()} style={{...button,background:side==="BUY"?"#275ac1":"#b83246",color:"#fff",opacity:busy||!totalSelected||!data.enabled||(priceMode==="QUOTE"&&data.quote?.marketStatus!=="REGULAR_SESSION")?0.5:1,padding:14}}>{busy?"회원별 체결 처리 중":totalSelected+"명 "+(side==="BUY"?"매수":"매도")+" 일괄 체결"}</button>
    {outcomes.length>0&&<div style={{display:"grid",gap:5,maxHeight:240,overflowY:"auto",fontSize:12}}>{outcomes.map(x=><div key={x.id} style={{padding:"8px 10px",background:x.ok?"#eefbf5":"#fff1f2",borderRadius:6,color:x.ok?"#166534":"#a32337"}}>{x.name} · {x.ok?"성공":"미처리/확인 필요"} · {x.detail}</div>)}</div>}
    {!data.enabled&&<p style={{fontSize:12,color:"#a33b48"}}>관리자 서비스에 내부 주식 거래 기능이 활성화되어 있지 않습니다.</p>}
   </section>
  </div>
  <section style={{background:"#fff",border:"1px solid #dee5f0",borderRadius:12,padding:18}}>
   <h2 style={{fontSize:18,fontWeight:750,marginBottom:12}}>관리자 대행 체결 기록</h2>
   <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:850,fontSize:13}}><thead><tr>{["체결시각","회원","종목","구분","수량","체결가","거래금액","처리 관리자","처리 사유"].map(x=><th key={x} style={{textAlign:"left",padding:"11px 7px",borderBottom:"1px solid #dee5f0"}}>{x}</th>)}</tr></thead><tbody>{data.history.map(x=><tr key={x.id} style={{borderBottom:"1px solid #edf1f6"}}><td style={{padding:"10px 7px"}}>{when(x.displayed_fill_at||x.created_at)}{x.specified_fill_at&&<div style={{fontSize:11,color:"#94505b"}}>관리자 지정 표시시각</div>}<div style={{fontSize:11,color:"#64748b"}}>실제 처리: {when(x.created_at)}</div></td><td>{x.legal_name||x.username}<div style={{fontSize:11,color:"#64748b"}}>{x.username}</div></td><td><strong>{stockNames[x.symbol]||x.symbol}</strong>{stockNames[x.symbol]&&<div style={{fontSize:11,color:"#64748b"}}>{x.symbol}</div>}</td><td>{x.side==="BUY"?"매수":"매도"}</td><td>{money(x.qty)}</td><td>{money(x.price_krw)}원{x.specified_price_krw!=null&&<div style={{fontSize:11,color:"#94505b"}}>관리자 지정 단가</div>}</td><td>{money(x.gross_krw)}원</td><td>{x.admin_username}</td><td>{x.reason}</td></tr>)}</tbody></table>
   {!data.history.length&&<p style={{padding:12,color:"#64748b"}}>관리자 대행 주문 기록이 없습니다.</p>}
   </div>
  </section>
 </main>;
}
