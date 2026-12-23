"use client";
import Link from "next/link";
import {useEffect,useMemo,useState} from "react";
type Round={symbol:string;round:number;roundId:string;startsAt:number;endsAt:number;orders:number;active:number;settled:number;amountKrw:string;incidentReason?:string|null;overrideOutcome?:string;overrideReason?:string|null};
type Order={id:string;user_id:string;username:string;symbol:string;direction:string;status:string;result:string|null;active_override:string|null;amount_krw:string;payout_krw:string|null;entry_price:string;exit_price:string|null;created_at:string;expires_at:string;correction:{status:string}|null};
type Preview={newResult:string;oldPayoutKrw:number;newPayoutKrw:number;deltaKrw:number;source:string};
const currentDate=(now=Date.now())=>new Date(now+9*3600000).toISOString().slice(0,10);
const currentRoundNumber=(duration:3|5,now=Date.now())=>Math.floor(((now+9*3600000)%86400000)/(duration*60000))+1;
const currency=(value:string|number|null)=>Number(value||0).toLocaleString("ko-KR")+"원";
const time=(value:number)=>new Date(value+9*3600000).toISOString().slice(11,16);
const label=(s:string)=>s==="NQ"?"NASDAQ":/^NQ[FGHJKMNQUVXZ][0-9]{1,2}$/.test(s)?"NASDAQ ("+s+")":s;
const inputStyle:React.CSSProperties={padding:"10px 12px",border:"1px solid #dbe3ed",borderRadius:9,background:"#fff",color:"#203552",width:"100%",minWidth:0};
export default function CfdRoundCorrections(){
 const [date,setDate]=useState(currentDate),[duration,setDuration]=useState<3|5>(3),[symbol,setSymbol]=useState("BTCUSDT"),[roundNumber,setRoundNumber]=useState(()=>String(currentRoundNumber(3)));
 const [clock,setClock]=useState(Date.now),[showPast,setShowPast]=useState(false);
 const [rounds,setRounds]=useState<Round[]>([]),[chosen,setChosen]=useState<Round|null>(null),[orders,setOrders]=useState<Order[]>([]);
 const [selected,setSelected]=useState<Order|null>(null),[result,setResult]=useState("AUTO"),[reason,setReason]=useState(""),[preview,setPreview]=useState<Preview|null>(null);
 const [roundDirection,setRoundDirection]=useState("AUTO"),[roundReason,setRoundReason]=useState(""),[roundPreview,setRoundPreview]=useState<{count:number;up:number;down:number}|null>(null);
 const [incidentReason,setIncidentReason]=useState(""),[incidentSaving,setIncidentSaving]=useState(false);
 const [correctedPrice,setCorrectedPrice]=useState(""),[evidence,setEvidence]=useState(""),[priceReason,setPriceReason]=useState(""),[pricePreview,setPricePreview]=useState<{matched:number;affected:number;deltaKrw:number;oldPrice:string|null;newPrice:number}|null>(null),[priceSaving,setPriceSaving]=useState(false);
 const [loading,setLoading]=useState(false),[orderLoading,setOrderLoading]=useState(false),[saving,setSaving]=useState(false);
 const [error,setError]=useState(""),[notice,setNotice]=useState("");
 const symbols=useMemo(()=>[...new Set(["BTCUSDT","ETHUSDT","SOLUSDT","XRPUSDT","BNBUSDT","DOGEUSDT","XAUUSD","NQ",...rounds.map(x=>x.symbol)])].sort(),[rounds]);
 const today=currentDate(clock),isToday=date===today,currentRound=currentRoundNumber(duration,clock);
 const allForSymbol=useMemo(()=>rounds.filter(x=>x.symbol===symbol).sort((a,b)=>a.round-b.round),[rounds,symbol]);
 const pastCount=isToday?allForSymbol.filter(x=>x.round<currentRound).length:0;
 const filtered=useMemo(()=>allForSymbol.filter(x=>!isToday||showPast||x.round>=currentRound),[allForSymbol,isToday,showPast,currentRound]);
 useEffect(()=>{const id=setInterval(()=>setClock(Date.now()),15000);return()=>clearInterval(id)},[]);
 useEffect(()=>{setRoundNumber(String(date===currentDate(clock)?currentRoundNumber(duration,clock):1));setShowPast(false)},[date,duration]);
 function goToCurrent(){const now=Date.now();const kstDate=currentDate(now),current=currentRoundNumber(duration,now);setClock(now);setRoundNumber(String(current));setShowPast(false);if(date!==kstDate){setDate(kstDate);return}const row=rounds.find(x=>x.round===current&&x.symbol===symbol);if(row)void showRound(row);else setError("현재 회차 목록을 불러오는 중입니다. 새로고침을 눌러주세요.")}
 async function refreshRounds(signal?:AbortSignal){
  setLoading(true);setError("");
  try{
   const p=new URLSearchParams({date,duration:String(duration),symbol});
   const r=await fetch("/api/admin/cfd-corrections/rounds?"+p,{cache:"no-store",signal});
   const j=await r.json();if(!r.ok)throw Error(j.error||"회차 조회 실패");
   if(!signal?.aborted)setRounds(j.rounds||[]);
  }catch(e){if(!signal?.aborted)setError(e instanceof Error?e.message:"회차 조회에 실패했습니다.")}
  finally{if(!signal?.aborted)setLoading(false)}
 }
 useEffect(()=>{const controller=new AbortController();setChosen(null);setOrders([]);setRoundPreview(null);void refreshRounds(controller.signal);return()=>controller.abort()},[date,duration,symbol]);
 async function showRound(round:Round){
  setChosen(round);setSelected(null);setOrders([]);setRoundPreview(null);setRoundDirection(round.overrideOutcome||"AUTO");setRoundReason(round.overrideReason||"");setPricePreview(null);setCorrectedPrice("");setEvidence("");setPriceReason("");setIncidentReason(round.incidentReason||"");setOrderLoading(true);setError("");
  try{
   const p=new URLSearchParams({date,duration:String(duration),symbol:round.symbol,round:String(round.round)});
   const r=await fetch("/api/admin/cfd-corrections/rounds?"+p,{cache:"no-store"});
   const j=await r.json();if(!r.ok)throw Error(j.error||"주문 조회 실패");
   setOrders(j.orders||[]);if(j.roundOverride){setRoundDirection(j.roundOverride.outcome||"AUTO");setRoundReason(j.roundOverride.reason||"")}
   const check=await fetch("/api/admin/cfd-corrections/rounds/price?"+p,{cache:"no-store"});
   if(check.ok){const saved=await check.json();if(saved.record){setCorrectedPrice(String(saved.record.exit_price));setEvidence(String(saved.record.evidence_source||""));setPriceReason(String(saved.record.reason||""))}}
  }catch(e){setError(e instanceof Error?e.message:"주문 목록을 불러오지 못했습니다.")}
  finally{setOrderLoading(false)}
 }
 function choose(o:Order){setSelected(o);setResult(o.status==="ACTIVE"?(o.active_override||"AUTO"):"AUTO");setReason("");setPreview(null);setError("");setNotice("")}
 async function submit(dryRun:boolean){
  if(!selected||saving)return;
  const minimum=selected.status==="ACTIVE"?5:10;
  if(reason.trim().length<minimum){setError("보정 사유를 "+minimum+"자 이상 입력해 주세요.");return}
  if(selected.status==="SETTLED"&&!dryRun&&!preview){setError("정산 완료 건은 먼저 지급 차액을 확인해 주세요.");return}
  if(!dryRun&&!confirm(selected.username+" 회원의 "+label(selected.symbol)+" 거래를 "+result+" 판정으로 "+(selected.status==="ACTIVE"?"예약":"정정")+"하시겠습니까?"))return;
  setSaving(true);setError("");setNotice("");
  try{
   const endpoint=selected.status==="ACTIVE"?"/api/admin/cfd-corrections/active":"/api/admin/cfd-corrections/save";
   const body=selected.status==="ACTIVE"?{orderId:selected.id,result,reason:reason.trim()}:{orderId:selected.id,result,reason:reason.trim(),dryRun};
   const resp=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
   const data=await resp.json();if(!resp.ok)throw Error(data.error||"보정 실패");
   if(dryRun){setPreview(data);setNotice("검증 결과와 지급 차액을 확인한 후 저장하세요.")}
   else{const round=chosen;setSelected(null);setPreview(null);if(round)await showRound(round);setNotice(selected.status==="ACTIVE"?"회차 내 거래의 판정보정 예약 완료":"정산 차액 "+Number(data.deltaKrw||0).toLocaleString("ko-KR")+"원 반영 완료");void refreshRounds()}
  }catch(e){setError(e instanceof Error?e.message:"보정 처리에 실패했습니다.")}
  finally{setSaving(false)}
 }
 async function applyWholeRound(dryRun:boolean){
  if(!chosen||saving)return;
  if(roundReason.trim().length<5){setError("판정보정 사유를 5자 이상 작성해 주세요.");return}
  if(!dryRun&&!confirm(chosen.round+"회차 "+label(chosen.symbol)+" 판정을 "+(roundDirection==="UP"?"상승":roundDirection==="DOWN"?"하락":roundDirection==="VOID"?"무효":"자동")+"으로 저장하시겠습니까? 이 회차에 거래가 없어도 판정값은 저장됩니다."))return;
  setSaving(true);setError("");
  try{
   const response=await fetch("/api/admin/cfd-corrections/rounds/apply",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({date,duration,round:chosen.round,symbol:chosen.symbol,direction:roundDirection,reason:roundReason.trim(),dryRun})});
   const data=await response.json();if(!response.ok)throw Error(data.error||"회차 예약 실패");
   if(dryRun){setRoundPreview({count:data.count,up:data.up,down:data.down})}
   else{const session=chosen;setRoundPreview(null);await showRound({...session,overrideOutcome:roundDirection,overrideReason:roundReason});setNotice(session.round+"회차 판정보정 저장 완료 · 현재 거래 "+data.count+"건. 거래가 0건이어도 회차 판정은 유지됩니다.");void refreshRounds()}
  }catch(e){setError(e instanceof Error?e.message:"회차 예약 실패")}
  finally{setSaving(false)}
 }
 async function applyRoundPrice(dryRun:boolean){
  if(!chosen||priceSaving)return;
  const value=Number(correctedPrice);
  if(!Number.isFinite(value)||value<=0){setError("검증된 종료 가격을 입력해 주세요.");return}
  if(evidence.trim().length<8||priceReason.trim().length<10){setError("시세 확인 자료(8자 이상)와 정정 사유(10자 이상)를 입력해 주세요.");return}
  if(!dryRun&&!pricePreview){setError("정정 전에 영향 거래와 금액을 먼저 확인해 주세요.");return}
  if(!dryRun&&!confirm(chosen.round+"회차 종료 가격을 "+correctedPrice+"로 정정하고 "+pricePreview?.affected+"건의 지급 차액 "+currency(pricePreview?.deltaKrw||0)+"을 반영하시겠습니까?"))return;
  setPriceSaving(true);setError("");setNotice("");
  try{
   const r=await fetch("/api/admin/cfd-corrections/rounds/price",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({date,symbol:chosen.symbol,duration,round:chosen.round,exitPrice:value,evidence:evidence.trim(),reason:priceReason.trim(),dryRun})});
   const data=await r.json();if(!r.ok)throw Error(data.error||"회차 가격 정정 실패");
   if(dryRun)setPricePreview(data);
   else{setPricePreview(null);const row=chosen;await showRound(row);setNotice("회차 정정 완료: 영향 "+data.affected+"건, 지급 차액 "+currency(data.deltaKrw)+". 주문이 0건이어도 해당 회차의 수정 가격은 저장됩니다.");void refreshRounds()}
  }catch(e){setError(e instanceof Error?e.message:"가격 정정 실패")}
  finally{setPriceSaving(false)}
 }
 async function recordIncident(){
  if(!chosen||incidentSaving)return;
  if(incidentReason.trim().length<10){setError("오류 내용을 10자 이상 기록해 주세요.");return}
  setIncidentSaving(true);setError("");setNotice("");
  try{
   const resp=await fetch("/api/admin/cfd-corrections/rounds/incident",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({date,symbol:chosen.symbol,duration,round:chosen.round,reason:incidentReason.trim()})});
   const data=await resp.json();if(!resp.ok)throw Error(data.error||"오류 회차 등록 실패");
   setChosen({...chosen,incidentReason:incidentReason.trim()});setNotice(chosen.round+"회차 오류 검토 기록을 저장했습니다. 거래 승패나 지갑 잔액은 변경되지 않습니다.");void refreshRounds();
  }catch(e){setError(e instanceof Error?e.message:"오류 회차 등록 실패")}finally{setIncidentSaving(false)}
 }
 const button:React.CSSProperties={padding:"11px 16px",border:"1px solid #cbd6e5",borderRadius:9,background:"#fff",color:"#244063",fontWeight:750,cursor:"pointer"};
 return <main style={{maxWidth:1200,margin:"0 auto",padding:"clamp(12px,2vw,25px)",color:"#203552",background:"#f6f8fb",minHeight:"75vh",borderRadius:14}}>
  <header style={{display:"flex",gap:12,justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",marginBottom:20}}>
   <div><h1 style={{fontSize:24,fontWeight:850}}>CFD 회차별 판정보정</h1><p style={{fontSize:13,color:"#63758f",marginTop:6}}>종목·3분/5분·회차를 선택해 판정을 직접 저장합니다. 회원 거래가 0건이어도 해당 회차 판정값을 설정할 수 있습니다.</p></div>
   <Link href="/admin/cfd-corrections" style={{...button,textDecoration:"none"}}>기존 상세 관리</Link>
  </header>
  <section style={{background:"#fff",padding:17,borderRadius:13,border:"1px solid #e1e7f0",marginBottom:17}}>
   <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:10}}>
    <label style={{fontSize:12,fontWeight:700}}>거래 날짜 (한국시간)<input type="date" value={date} onChange={e=>setDate(e.target.value)} style={{...inputStyle,marginTop:7}}/></label>
    <label style={{fontSize:12,fontWeight:700}}>거래 시간<select value={duration} onChange={e=>setDuration(Number(e.target.value) as 3|5)} style={{...inputStyle,marginTop:7}}><option value={3}>3분 회차 (480회)</option><option value={5}>5분 회차 (288회)</option></select></label>
    <label style={{fontSize:12,fontWeight:700}}>종목<select value={symbol} onChange={e=>{setSymbol(e.target.value);setChosen(null);setOrders([])}} style={{...inputStyle,marginTop:7}}>{symbols.map(x=><option key={x} value={x}>{label(x)}</option>)}</select></label>
    <label style={{fontSize:12,fontWeight:700}}>회차 번호 (직접 지정)<input type="number" min={1} max={1440/duration} value={roundNumber} onChange={e=>setRoundNumber(e.target.value)} style={{...inputStyle,marginTop:7}}/><button type="button" style={{marginTop:6,padding:"6px 10px",border:"1px solid #dbe3ed",borderRadius:7,background:"#f8fbff",color:"#325b8d",fontSize:12,fontWeight:700}} onClick={()=>{const value=Number(roundNumber);const row=rounds.find(x=>x.round===value&&x.symbol===symbol);if(row)void showRound(row);else setError("올바른 회차 번호를 입력해 주세요.")}}>해당 회차 열기</button></label>
   </div>
  </section>
  {error&&<p role="alert" style={{background:"#fff0f1",color:"#a9283e",padding:12,borderRadius:9,marginBottom:13,overflowWrap:"anywhere"}}>{error}</p>}
  {notice&&<p role="status" style={{background:"#edf7ff",color:"#225288",padding:12,borderRadius:9,marginBottom:13}}>{notice}</p>}
  <section style={{background:"#fff",border:"1px solid #e1e7f0",borderRadius:13,padding:17,marginBottom:16}}>
   <div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center",flexWrap:"wrap",marginBottom:13}}><h2 style={{fontSize:17,fontWeight:800}}>회차 선택 <small style={{fontSize:12,color:"#8490a2"}}>{loading?"조회 중":filtered.length+"개 회차"}</small></h2><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button type="button" onClick={goToCurrent} style={{...button,background:"#315dbc",borderColor:"#315dbc",color:"#fff"}}>현재 회차 바로가기 ({currentRound}회차)</button><button type="button" onClick={()=>void refreshRounds()} disabled={loading} style={button}>새로고침</button></div></div>
   {isToday&&<div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",marginBottom:14,fontSize:12,color:"#63758f"}}><span>현재 {currentRound}회차 · 오늘의 남은 회차부터 표시</span>{pastCount>0&&<button type="button" onClick={()=>setShowPast(x=>!x)} style={{...button,padding:"7px 10px",fontSize:12}}>{showPast?"지난 회차 접기":`지난 회차 ${pastCount}개 보기`}</button>}</div>}
   {filtered.length===0&&!loading?<p style={{fontSize:13,color:"#76869c",padding:"18px 0"}}>회차 목록을 불러오지 못했습니다. 새로고침을 눌러주세요.</p>:<div style={{maxHeight:380,overflowY:"auto",display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(240px,1fr))",gap:9}}>
    {filtered.map(x=><button key={x.roundId+":"+x.symbol} type="button" onClick={()=>void showRound(x)} style={{textAlign:"left",padding:13,borderRadius:9,border:"1px solid "+(chosen?.roundId===x.roundId&&chosen?.symbol===x.symbol?"#315dbc":"#e1e7f0"),background:chosen?.roundId===x.roundId&&chosen?.symbol===x.symbol?"#eef4ff":"#fff",cursor:"pointer",color:"#203552"}}>
     <strong style={{fontSize:15}}>{x.round}회차 · {label(x.symbol)}</strong><div style={{color:"#7888a0",fontSize:12,marginTop:5}}>{time(x.startsAt)} ~ {time(x.endsAt)} (KST)</div>
     <div style={{fontSize:12,marginTop:6}}>거래 {x.orders}건 · 진행 {x.active}건 · 완료 {x.settled}건{x.overrideOutcome&&x.overrideOutcome!=="AUTO"?" · 판정 "+(x.overrideOutcome==="UP"?"상승":x.overrideOutcome==="DOWN"?"하락":"무효"):""}</div>
    </button>)}
   </div>}
  </section>
  {chosen&&<section style={{background:"#fff",border:"1px solid #e1e7f0",borderRadius:13,padding:17}}>
   <h2 style={{fontSize:17,fontWeight:800,marginBottom:12}}>{chosen.round}회차 · {label(chosen.symbol)} <span style={{fontSize:12,color:"#74869d",fontWeight:500}}>{time(chosen.startsAt)} ~ {time(chosen.endsAt)}</span></h2>
   <div style={{border:"1px solid #c6d7ef",background:"#f2f7ff",borderRadius:12,padding:16,marginBottom:16}}>
    <h3 style={{fontWeight:850,fontSize:16,marginBottom:7}}>회차 종료시세 판정보정</h3>
    <p style={{fontSize:12,color:"#63758f",marginBottom:12}}>회원 주문이 없어도 회차를 선택할 수 있습니다. 종료된 회차의 잘못된 시세를 정정하면 해당 회차의 모든 정산 완료 거래를 재계산하고, 시세 오류로 대기 중인 거래도 정정 가격으로 처리합니다. 원본 시세와 변경 이력은 보존됩니다.</p>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:10}}>
     <label style={{fontSize:12,fontWeight:750}}>확인된 회차 종료가<input type="number" inputMode="decimal" min="0.00000001" step="any" value={correctedPrice} onChange={e=>{setCorrectedPrice(e.target.value);setPricePreview(null)}} style={{...inputStyle,marginTop:6}} placeholder="검증된 종료가"/></label>
     <label style={{fontSize:12,fontWeight:750}}>시세 확인 자료<input value={evidence} maxLength={1000} onChange={e=>{setEvidence(e.target.value);setPricePreview(null)}} style={{...inputStyle,marginTop:6}} placeholder="공식 시세 기준시각·자료 출처"/></label>
     <label style={{fontSize:12,fontWeight:750}}>정정 사유<input value={priceReason} maxLength={2000} onChange={e=>{setPriceReason(e.target.value);setPricePreview(null)}} style={{...inputStyle,marginTop:6}} placeholder="발생 오류·조치 내용"/></label>
    </div>
    {pricePreview&&<p style={{fontSize:13,margin:"12px 0",fontWeight:750,color:"#244c83"}}>정정 대상 {pricePreview.matched}건 · 변경 {pricePreview.affected}건 · 지갑 정산 차액 {currency(pricePreview.deltaKrw)}</p>}
    <div style={{display:"flex",gap:9,marginTop:13,flexWrap:"wrap"}}><button type="button" disabled={priceSaving} onClick={()=>void applyRoundPrice(true)} style={button}>정정 영향 확인</button><button type="button" disabled={priceSaving||!pricePreview} onClick={()=>void applyRoundPrice(false)} style={{...button,background:"#315dbc",borderColor:"#315dbc",color:"#fff"}}>검증 가격으로 회차 정정</button></div>
    {chosen.endsAt>Date.now()&&<p style={{fontSize:12,color:"#a45b27",marginTop:8}}>아직 종료되지 않은 회차는 지정 및 오류 기록만 가능하며, 종료 시세 정정은 회차 만기 후 적용됩니다.</p>}
   </div>
   <div style={{border:"1px solid #d7e1ef",background:"#f8fbff",borderRadius:11,padding:15,marginBottom:16}}>
    <h3 style={{fontWeight:800,fontSize:15}}>이 회차 오류 검토 기록</h3>
    <p style={{fontSize:12,color:"#63758f",margin:"6px 0 12px"}}>주문이 0건이어도 회차와 오류 내용을 저장할 수 있습니다. 시장 판정과 잔액은 임의 변경하지 않습니다.</p>
    <label style={{fontSize:12,fontWeight:750}}>장애·오류 내용<textarea rows={2} value={incidentReason} onChange={e=>setIncidentReason(e.target.value)} maxLength={2000} placeholder="발생한 시세·결과 처리 오류를 10자 이상 기록" style={{...inputStyle,marginTop:6}}/></label>
    <button type="button" disabled={incidentSaving} onClick={()=>void recordIncident()} style={{padding:"10px 16px",background:"#294e88",border:0,color:"#fff",fontWeight:700,borderRadius:8,marginTop:10}}>{incidentSaving?"저장 중":"오류 회차 기록 저장"}</button>
   </div>
   <div style={{border:"2px solid #315dbc",background:"#f4f8ff",borderRadius:12,padding:16,marginBottom:16}}>
    <h3 style={{fontWeight:850,fontSize:17,marginBottom:7}}>회차 판정보정</h3>
    <p style={{fontSize:12,color:"#63758f",marginBottom:12}}>이 회차 자체의 결과를 저장합니다. 거래가 없어도 저장되며, 해당 회차 정산 시 모든 주문에 같은 회차 판정이 적용됩니다. 개별 판정보정은 예외 처리용으로 그대로 유지됩니다.</p>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:10}}>
     <label style={{fontSize:12,fontWeight:750}}>회차 판정<select value={roundDirection} style={{...inputStyle,marginTop:6}} onChange={e=>{setRoundDirection(e.target.value);setRoundPreview(null)}}><option value="AUTO">자동 판정</option><option value="UP">상승</option><option value="DOWN">하락</option><option value="VOID">무효</option></select></label>
     <label style={{fontSize:12,fontWeight:750}}>판정보정 사유<input style={{...inputStyle,marginTop:6}} value={roundReason} maxLength={2000} onChange={e=>{setRoundReason(e.target.value);setRoundPreview(null)}} placeholder="사유 5자 이상"/></label>
    </div>
    {roundPreview&&<p style={{fontSize:13,marginTop:11,color:"#355c91"}}>현재 이 회차 거래 {roundPreview.count}건 · 상승 주문 {roundPreview.up}건 · 하락 주문 {roundPreview.down}건</p>}
    <div style={{display:"flex",gap:9,flexWrap:"wrap",marginTop:11}}><button type="button" disabled={saving} onClick={()=>void applyWholeRound(true)} style={button}>현재 거래 건수 확인</button><button type="button" disabled={saving} onClick={()=>void applyWholeRound(false)} style={{...button,background:"#315dbc",borderColor:"#315dbc",color:"#fff"}}>{saving?"저장 중":"회차 판정보정 저장"}</button></div>
   </div>
   {orderLoading?<p>거래를 불러오는 중입니다.</p>:!orders.length?<p>해당 회차의 거래가 없습니다.</p>:<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:13,minWidth:600}}>
    <thead><tr>{["회원","방향","거래금액","현재 판정","예약 보정","관리"].map(h=><th key={h} style={{textAlign:"left",color:"#61748d",padding:"10px 8px",borderBottom:"1px solid #e1e7f0"}}>{h}</th>)}</tr></thead>
    <tbody>{orders.map(o=><tr key={o.id} style={{borderBottom:"1px solid #edf1f6"}}><td style={{padding:"12px 8px"}}>{o.username}</td><td>{o.direction==="UP"?"상승":"하락"}</td><td>{currency(o.amount_krw)}</td><td>{o.result==="WIN"?"수익":o.result==="LOSS"?"손실":o.result||"진행 중"}</td><td>{o.active_override||"—"}</td><td><button type="button" onClick={()=>choose(o)} style={{...button,padding:"8px 12px",whiteSpace:"nowrap"}}>보정</button></td></tr>)}</tbody>
   </table></div>}
   {selected&&<div style={{marginTop:18,border:"1px solid #cad7e9",background:"#f8fbff",borderRadius:12,padding:17}}>
    <div style={{display:"flex",justifyContent:"space-between",gap:10,alignItems:"center"}}><h3 style={{fontWeight:800,fontSize:16}}>{selected.username} · {label(selected.symbol)} 판정보정</h3><button type="button" onClick={()=>setSelected(null)} style={button}>닫기</button></div>
    <p style={{fontSize:12,color:"#63758f",margin:"9px 0 15px"}}>{selected.status==="ACTIVE"?"진행 중: 만기 정산 시 반영되는 예약값":"정산 완료: 검증 후 실제 지급 차액이 지갑에 반영됨"}</p>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:11}}>
     <label style={{fontSize:13,fontWeight:750}}>정정 판정<select style={{...inputStyle,marginTop:6}} value={result} onChange={e=>{setResult(e.target.value);setPreview(null)}}><option value="AUTO">시장 기준 자동 판정</option><option value="WIN">WIN · 수익</option><option value="LOSS">LOSS · 손실</option><option value="VOID">VOID · 검증된 장애만</option></select></label>
     <label style={{fontSize:13,fontWeight:750}}>정정 사유<textarea style={{...inputStyle,marginTop:6}} rows={2} maxLength={2000} value={reason} onChange={e=>{setReason(e.target.value);setPreview(null)}} placeholder={selected.status==="ACTIVE"?"사유 5자 이상":"사유 10자 이상"}/></label>
    </div>
    {preview&&<div style={{padding:12,marginTop:10,background:"#fff",border:"1px solid #dbe3ed",borderRadius:9,fontSize:13}}>정정 전: {currency(preview.oldPayoutKrw)} / 정정 후: {currency(preview.newPayoutKrw)} / 차액: {currency(preview.deltaKrw)}</div>}
    <div style={{display:"flex",flexWrap:"wrap",gap:9,marginTop:13}}>{selected.status==="SETTLED"&&<button type="button" disabled={saving} onClick={()=>void submit(true)} style={button}>지급 차액 확인</button>}<button type="button" disabled={saving} onClick={()=>void submit(false)} style={{...button,background:"#b5233a",borderColor:"#b5233a",color:"#fff"}}>{saving?"처리 중":selected.status==="ACTIVE"?"예약 저장":"정정 저장"}</button></div>
   </div>}
  </section>}
 </main>;
}
