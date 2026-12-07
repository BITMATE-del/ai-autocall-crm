"use client";
import {useEffect,useRef,useState} from "react";
type Member={id:string;username:string;legal_name:string|null;balance:string;holding:null|{qty:string;cost_krw:string;locked_qty:string}};
type History={id:string;user_id:string;username:string;legal_name:string|null;symbol:string;side:string;qty:string;price_krw:string;gross_krw:string;created_at:string;displayed_fill_at:string;specified_price_krw:string|null;specified_fill_at:string|null;reason:string;admin_username:string};
type Quote={price:number;asOf:string;marketStatus:string;provider:string};
type Result={members:Member[];history:History[];quote:Quote|null;quoteError:string|null;enabled:boolean};
const field={border:"1px solid #cbd5e1",borderRadius:8,padding:"11px 13px",width:"100%",background:"#fff",color:"#162339",fontSize:14};
const button={padding:"10px 16px",border:"1px solid #a5b9d8",borderRadius:8,background:"#fff",color:"#1e477a",fontWeight:700,cursor:"pointer"};
const money=(n:number|string)=>Number(n||0).toLocaleString("ko-KR");
const when=(x:string)=>new Date(x).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"});
export default function StockExecutions({scope="admin"}:{scope?:"admin"|"partner"}){
 const api="/api/"+scope+"/stock-executions";
 const [search,setSearch]=useState(""),[symbol,setSymbol]=useState("005930"),[side,setSide]=useState<"BUY"|"SELL">("BUY"),[qty,setQty]=useState("1"),[reason,setReason]=useState(""),[selectedMembers,setSelectedMembers]=useState<Member[]>([]);
 const [priceMode,setPriceMode]=useState<"QUOTE"|"CUSTOM">("QUOTE"),[manualPrice,setManualPrice]=useState(""),[timeMode,setTimeMode]=useState<"NOW"|"CUSTOM">("NOW"),[manualTime,setManualTime]=useState("");
 const [data,setData]=useState<Result>({members:[],history:[],quote:null,quoteError:null,enabled:false}),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [outcomes,setOutcomes]=useState<{id:string;name:string;ok:boolean;detail:string}[]>([]);
 const orderIds=useRef<Record<string,string>>({});
 async function load(q=search,code=symbol,signal?:AbortSignal){setLoading(true);try{
  const r=await fetch(api+"?"+new URLSearchParams({q,symbol:code}),{cache:"no-store",signal});
  const j=await r.json();if(!r.ok)throw Error(j.error||"회원 조회 실패");
  if(!signal?.aborted){setData(j);setSelectedMembers(prev=>prev.map(m=>(j.members as Member[]).find(x=>x.id===m.id)||m));setError("")}
 }catch(e){if(!signal?.aborted)setError(e instanceof Error?e.message:"회원 조회 실패")}
 finally{if(!signal?.aborted)setLoading(false)}}
 useEffect(()=>{const controller=new AbortController();const handle=setTimeout(()=>{void load(search,symbol,controller.signal)},350);return()=>{clearTimeout(handle);controller.abort()}},[search,symbol]);
 const selectedIds=new Set(selectedMembers.map(m=>m.id));
 function choose(member:Member){if(busy)return;setSelectedMembers(prev=>prev.some(m=>m.id===member.id)?prev.filter(m=>m.id!==member.id):prev.length>=50?prev:[...prev,member]);setNotice("");setError("");setOutcomes([])}
 function selectVisible(){if(busy)return;setSelectedMembers(prev=>{const known=new Set(prev.map(m=>m.id));return [...prev,...data.members.filter(m=>!known.has(m.id))].slice(0,50)});setOutcomes([])}
 function clearSelection(){if(busy)return;setSelectedMembers([]);orderIds.current={};setOutcomes([])}
 function orderChange(){setNotice("");setOutcomes([]);orderIds.current={}}
 async function submit(){if(busy||selectedMembers.length===0)return;
  const count=Number(qty);
  if(!/^\\d{6}$/.test(symbol)||!Number.isSafeInteger(count)||count<1||count>999999){setError("종목코드 6자리와 수량을 확인해 주세요.");return}
  if(reason.trim().length<10||reason.trim().length>500){setError("실행 사유를 10~500자로 입력해 주세요.");return}
  if(!data.enabled){setError("내부 거래 기능이 비활성화되어 있습니다.");return}
  if(priceMode==="QUOTE"&&(!data.quote||data.quote.marketStatus!=="REGULAR_SESSION")){setError("정상 시세·장 운영 여부가 확인되지 않아 시세 체결할 수 없습니다.");return}
  const specified=Number(manualPrice);
  if(priceMode==="CUSTOM"&&(!/^\\d{1,8}$/.test(manualPrice)||!Number.isSafeInteger(specified)||specified<1||specified>10000000)){setError("지정 단가는 1~10,000,000원 정수로 입력해 주세요.");return}
  let selectedTime:string|null=null;
  if(timeMode==="CUSTOM"){const dt=new Date(manualTime);if(!manualTime||!Number.isFinite(dt.getTime())||dt.getTime()<Date.UTC(2020,0,1)||dt.getTime()>Date.now()+60000){setError("표시시각은 2020년 이후부터 현재까지 지정할 수 있습니다.");return}selectedTime=dt.toISOString()}
  const estimated=count*(priceMode==="CUSTOM"?specified:data.quote!.price);
  if(!Number.isSafeInteger(estimated)||estimated>10000000000){setError("회원별 거래금액은 최대 100억원이며 정수여야 합니다.");return}
  const eligible:Member[]=[],skipped:{id:string;name:string;ok:boolean;detail:string}[]=[];
  for(const m of selectedMembers){
   const why=side==="BUY"&&Number(m.balance)<estimated?"원화 잔액 부족":side==="SELL"&&count>Math.max(0,Number(m.holding?.qty||0)-Number(m.holding?.locked_qty||0))?"매도 가능 수량 부족":null;
   if(why)skipped.push({id:m.id,name:m.username,ok:false,detail:why});else eligible.push(m);
  }
  if(!eligible.length){setOutcomes(skipped);setError("체결 가능한 회원이 없습니다. 잔액과 보유수량을 확인해 주세요.");return}
  const action=side==="BUY"?"매수":"매도";
  if(!window.confirm("선택 "+selectedMembers.length+"명 중 "+eligible.length+"명에게 "+symbol+" "+count+"주씩 "+action+" 체결하시겠습니까?\\n회원별 예상 거래금액: "+money(estimated)+"원\\n체결 가능 금액은 회원별로 차감·정산됩니다.\\n제외 예정: "+skipped.length+"명\\n체결 단가: "+(priceMode==="CUSTOM"?"관리자 지정":"현재 기준 시세")+"\\n표시시각: "+(selectedTime?when(selectedTime):"실제 처리시각")+"\\n각 회원의 실제 체결 내역은 개별 기록됩니다."))return;
  setBusy(true);setError("");setNotice("");setOutcomes([]);
  const results=[...skipped];let next=0;
  const run=async()=>{while(next<eligible.length){
   const m=eligible[next++];const clientOrderId=orderIds.current[m.id]||(orderIds.current[m.id]=crypto.randomUUID());
   try{const r=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({userId:m.id,symbol,side,qty:String(count),reason:reason.trim(),clientOrderId,...(priceMode==="CUSTOM"?{manualPriceKrw:specified}:{}),...(selectedTime?{manualFillAt:selectedTime}:{})})});
    const j=await r.json();if(!r.ok)throw Error(j.message||j.error||"체결 실패");
    results.push({id:m.id,name:m.username,ok:true,detail:j.alreadyProcessed?"기존 체결 확인 · 중복 체결 없음":action+" "+count+"주 · "+money(j.priceKrw)+"원"});
   }catch(e){results.push({id:m.id,name:m.username,ok:false,detail:e instanceof Error?e.message:"체결 결과 확인 필요"})}
  }};
  try{await Promise.all(Array.from({length:Math.min(3,eligible.length)},()=>run()));
   const success=results.filter(x=>x.ok);setOutcomes(results);setSelectedMembers(prev=>prev.filter(m=>!success.some(s=>s.id===m.id)));
   for(const s of success)delete orderIds.current[s.id];
   setNotice("처리 완료 "+success.length+"명 · 미처리/확인 필요 "+(results.length-success.length)+"명. 실패 회원만 선택 상태로 남습니다.");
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
    <label style={{fontSize:13,fontWeight:650}}>국내주식 종목코드<input style={{...field,marginTop:6}} inputMode="numeric" maxLength={6} value={symbol} onChange={e=>{setSymbol(e.target.value.replace(/\D/g,"").slice(0,6));clearSelection();orderChange()}} placeholder="예: 005930"/></label>
    <label style={{fontSize:13,fontWeight:650}}>주문 수량 (주)<input style={{...field,marginTop:6}} inputMode="numeric" value={qty} onChange={e=>{setQty(e.target.value.replace(/\D/g,"").slice(0,6));orderChange()}}/></label>
    <label style={{fontSize:13,fontWeight:650}}>체결 단가 방식<select style={{...field,marginTop:6}} value={priceMode} onChange={e=>{setPriceMode(e.target.value as "QUOTE"|"CUSTOM");orderChange()}}><option value="QUOTE">현재 기준 시세</option><option value="CUSTOM">관리자 지정 단가</option></select></label>
    {priceMode==="CUSTOM"&&<label style={{fontSize:13,fontWeight:650}}>지정 체결 단가 (원)<input style={{...field,marginTop:6}} type="number" min="1" max="10000000" step="1" value={manualPrice} onChange={e=>{setManualPrice(e.target.value);orderChange()}} placeholder="예: 65000"/></label>}
    <label style={{fontSize:13,fontWeight:650}}>체결 표시시각<select style={{...field,marginTop:6}} value={timeMode} onChange={e=>{setTimeMode(e.target.value as "NOW"|"CUSTOM");orderChange()}}><option value="NOW">실제 처리시각</option><option value="CUSTOM">관리자 지정시각 (한국시간)</option></select></label>
    {timeMode==="CUSTOM"&&<label style={{fontSize:13,fontWeight:650}}>지정 표시시각 (한국시간)<input style={{...field,marginTop:6}} type="datetime-local" step="1" value={manualTime} onChange={e=>{setManualTime(e.target.value);orderChange()}}/></label>}
    {(priceMode==="CUSTOM"||timeMode==="CUSTOM")&&<p style={{fontSize:12,color:"#7b5261",lineHeight:1.6}}>관리자 지정 거래는 실제 처리시각과 지정값을 구분해 보관합니다. 회원 잔액 및 보유 수량 제한은 그대로 적용됩니다.</p>}
    <div style={{background:"#f3f7fd",borderRadius:9,padding:12,fontSize:13,display:"grid",gap:5}}>
     {priceMode==="CUSTOM"?<><span>관리자 지정 체결 단가: <strong>{money(manualPrice||0)}원</strong></span><span>예상 거래금액: {money(Number(manualPrice||0)*Number(qty||0))}원</span><span style={{fontSize:12,color:"#895663"}}>현재 시세 제공 여부와 별도로 관리자 지정 단가로 내부 체결합니다.</span></>:data.quote?<><span>참고 시세: <strong>{money(data.quote.price)}원</strong></span><span>예상 거래금액: {money(data.quote.price*Number(qty||0))}원</span><span style={{fontSize:12,color:"#66758c"}}>{data.quote.marketStatus==="REGULAR_SESSION"?"정규장 시세":"정규장 외"} · 서버 확인 시세로 결정</span></>:<span style={{color:"#8d4854"}}>{symbol.length===6?"시세 조회 불가 · 체결할 수 없습니다.":"종목코드를 입력해 주세요."}</span>}
    </div>
    <label style={{fontSize:13,fontWeight:650}}>관리자 처리 사유 (필수 · 10자 이상)<textarea rows={3} maxLength={500} style={{...field,marginTop:6,resize:"vertical"}} placeholder="체결 실패 원인, 회원의 주문 요청 근거, 확인 내역 등을 구체적으로 입력" value={reason} onChange={e=>setReason(e.target.value)}/></label>
    <button type="button" disabled={busy||!totalSelected||!data.enabled||(priceMode==="QUOTE"&&(!data.quote||data.quote.marketStatus!=="REGULAR_SESSION"))} onClick={()=>void submit()} style={{...button,background:side==="BUY"?"#275ac1":"#b83246",color:"#fff",opacity:busy||!totalSelected||!data.enabled||(priceMode==="QUOTE"&&data.quote?.marketStatus!=="REGULAR_SESSION")?0.5:1,padding:14}}>{busy?"회원별 체결 처리 중":totalSelected+"명 "+(side==="BUY"?"매수":"매도")+" 일괄 체결"}</button>
    {outcomes.length>0&&<div style={{display:"grid",gap:5,maxHeight:240,overflowY:"auto",fontSize:12}}>{outcomes.map(x=><div key={x.id} style={{padding:"8px 10px",background:x.ok?"#eefbf5":"#fff1f2",borderRadius:6,color:x.ok?"#166534":"#a32337"}}>{x.name} · {x.ok?"성공":"미처리/확인 필요"} · {x.detail}</div>)}</div>}
    {!data.enabled&&<p style={{fontSize:12,color:"#a33b48"}}>관리자 서비스에 내부 주식 거래 기능이 활성화되어 있지 않습니다.</p>}
   </section>
  </div>
  <section style={{background:"#fff",border:"1px solid #dee5f0",borderRadius:12,padding:18}}>
   <h2 style={{fontSize:18,fontWeight:750,marginBottom:12}}>관리자 대행 체결 기록</h2>
   <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",minWidth:850,fontSize:13}}><thead><tr>{["체결시각","회원","종목","구분","수량","체결가","거래금액","처리 관리자","처리 사유"].map(x=><th key={x} style={{textAlign:"left",padding:"11px 7px",borderBottom:"1px solid #dee5f0"}}>{x}</th>)}</tr></thead><tbody>{data.history.map(x=><tr key={x.id} style={{borderBottom:"1px solid #edf1f6"}}><td style={{padding:"10px 7px"}}>{when(x.displayed_fill_at||x.created_at)}{x.specified_fill_at&&<div style={{fontSize:11,color:"#94505b"}}>관리자 지정 표시시각</div>}<div style={{fontSize:11,color:"#64748b"}}>실제 처리: {when(x.created_at)}</div></td><td>{x.legal_name||x.username}<div style={{fontSize:11,color:"#64748b"}}>{x.username}</div></td><td>{x.symbol}</td><td>{x.side==="BUY"?"매수":"매도"}</td><td>{money(x.qty)}</td><td>{money(x.price_krw)}원{x.specified_price_krw!=null&&<div style={{fontSize:11,color:"#94505b"}}>관리자 지정 단가</div>}</td><td>{money(x.gross_krw)}원</td><td>{x.admin_username}</td><td>{x.reason}</td></tr>)}</tbody></table>
   {!data.history.length&&<p style={{padding:12,color:"#64748b"}}>관리자 대행 주문 기록이 없습니다.</p>}
   </div>
  </section>
 </main>;
}
