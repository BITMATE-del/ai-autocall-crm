"use client";
import {useEffect,useState} from "react";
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
 const [search,setSearch]=useState(""),[symbol,setSymbol]=useState("005930"),[side,setSide]=useState<"BUY"|"SELL">("BUY"),[qty,setQty]=useState("1"),[reason,setReason]=useState(""),[target,setTarget]=useState<string|null>(null);
 const [priceMode,setPriceMode]=useState<"QUOTE"|"CUSTOM">("QUOTE"),[manualPrice,setManualPrice]=useState(""),[timeMode,setTimeMode]=useState<"NOW"|"CUSTOM">("NOW"),[manualTime,setManualTime]=useState("");
 const [data,setData]=useState<Result>({members:[],history:[],quote:null,quoteError:null,enabled:false}),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[requestId,setRequestId]=useState("");
 useEffect(()=>{setRequestId(crypto.randomUUID())},[]);
 async function load(q=search,code=symbol,signal?:AbortSignal){setLoading(true);try{
  const r=await fetch(api+"?"+new URLSearchParams({q,symbol:code}),{cache:"no-store",signal});
  const j=await r.json();if(!r.ok)throw Error(j.error||"회원 조회 실패");
  if(!signal?.aborted){setData(j);setError("")}
 }catch(e){if(!signal?.aborted)setError(e instanceof Error?e.message:"회원 조회 실패")}
 finally{if(!signal?.aborted)setLoading(false)}}
 useEffect(()=>{const controller=new AbortController();const handle=setTimeout(()=>{void load(search,symbol,controller.signal)},350);return()=>{clearTimeout(handle);controller.abort()}},[search,symbol]);
 const selected=data.members.find(m=>m.id===target)||null;
 function choose(id:string){setTarget(id);setNotice("");setError("");setRequestId(crypto.randomUUID())}
 function orderChange(){setNotice("");setRequestId(crypto.randomUUID())}
 async function submit(){if(busy||!selected)return;
  const count=Number(qty);
  if(!/^\d{6}$/.test(symbol)||!Number.isSafeInteger(count)||count<1||count>999999){setError("종목코드 6자리와 수량을 확인해 주세요.");return}
  if(reason.trim().length<10||reason.trim().length>500){setError("실행 사유를 10~500자로 입력해 주세요.");return}
  if(!data.enabled){setError("내부 거래 기능이 비활성화되어 있습니다.");return}
  if(priceMode==="QUOTE"&&(!data.quote||data.quote.marketStatus!=="REGULAR_SESSION")){setError("정상 시세·장 운영 여부가 확인되지 않아 시세 체결할 수 없습니다.");return}
  const specified=Number(manualPrice);
  if(priceMode==="CUSTOM"&&(!/^\d{1,8}$/.test(manualPrice)||!Number.isSafeInteger(specified)||specified<1||specified>10000000)){setError("지정 단가는 1~10,000,000원 정수로 입력해 주세요.");return}
  let selectedTime:string|null=null;
  if(timeMode==="CUSTOM"){const dt=new Date(manualTime);if(!manualTime||!Number.isFinite(dt.getTime())||dt.getTime()<Date.UTC(2020,0,1)||dt.getTime()>Date.now()+60000){setError("표시시각은 2020년 이후부터 현재까지 지정할 수 있습니다.");return}selectedTime=dt.toISOString()}
  const estimated=count*(priceMode==="CUSTOM"?specified:data.quote!.price);
  if(!Number.isSafeInteger(estimated)||estimated>10000000000){setError("거래금액은 최대 100억원이며 정수여야 합니다.");return}
  if(side==="BUY"&&Number(selected.balance)<estimated){setError("회원 보유 원화 잔액이 부족합니다.");return}
  if(side==="SELL"&&count>Math.max(0,Number(selected.holding?.qty||0)-Number(selected.holding?.locked_qty||0))){setError("회원의 매도 가능 수량을 초과했습니다.");return}
  const action=side==="BUY"?"매수":"매도";
  if(!window.confirm(selected.username+" ("+(selected.legal_name||"실명 없음")+") 회원 계정에 "+symbol+" "+count+"주를 관리자 대행 "+action+" 주문하시겠습니까?\n예상 거래금액: "+money(estimated)+"원\n단가 방식: "+(priceMode==="CUSTOM"?"관리자 지정":"기준 시세")+"\n표시시각: "+(selectedTime?when(selectedTime)+" (관리자 지정)":"실제 처리시각")+"\n실제 처리시각과 지정값은 별도 기록됩니다. 원화 잔액과 보유 수량을 정산합니다."))return;
  setBusy(true);setError("");setNotice("");
  try{const r=await fetch(api,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({userId:selected.id,symbol,side,qty:String(count),reason:reason.trim(),clientOrderId:requestId,...(priceMode==="CUSTOM"?{manualPriceKrw:specified}:{}),...(selectedTime?{manualFillAt:selectedTime}:{})})});
   const j=await r.json();if(!r.ok)throw Error(j.message||j.error||"주문 체결에 실패했습니다.");
   setNotice(j.alreadyProcessed?"이미 처리된 동일 주문입니다. 추가 체결하지 않았습니다.":action+" 체결 완료 · "+symbol+" "+count+"주 · 체결가 "+money(j.priceKrw)+"원 · 거래금액 "+money(j.grossKrw)+"원");
   setRequestId(crypto.randomUUID());setReason("");await load(search,symbol);
  }catch(e){setError(e instanceof Error?e.message:"체결 처리 실패 · 결과 확인 후 재시도해 주세요.")}
  finally{setBusy(false)}
 }
 const available=selected?Math.max(0,Number(selected.holding?.qty||0)-Number(selected.holding?.locked_qty||0)):0;
 return <main style={{padding:"clamp(14px,3vw,26px)",background:"#f4f6fa",borderRadius:14,color:"#172338",display:"grid",gap:18}}>
  <div><h1 style={{fontSize:24,fontWeight:800,marginBottom:6}}>회원 주식 매수·매도</h1><p style={{fontSize:13,color:"#607188",lineHeight:1.7}}>{scope==="admin"?"본사 관리자 전용":"부본사·영업자 전용 · 담당 회원에 한해 권한 부여 시 이용"} · 회원 계정에 국내주식 매수·매도를 대행합니다. 실제 외부 거래소 주문은 발생하지 않으며, 회원과 동일한 내부 체결 및 잔액·보유 수량 정산 규칙을 적용합니다.</p></div>
  {error&&<div role="alert" style={{background:"#fff1f2",color:"#ad1d37",padding:12,borderRadius:9,overflowWrap:"anywhere"}}>{error}</div>}
  {notice&&<div role="status" style={{background:"#ecfdf5",color:"#166534",padding:12,borderRadius:9}}>{notice}</div>}
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,300px),1fr))",gap:16}}>
   <section style={{background:"#fff",border:"1px solid #dee5f0",borderRadius:12,padding:18,display:"grid",gap:12,alignContent:"start"}}>
    <h2 style={{fontSize:18,fontWeight:750}}>1. 회원 계정 선택</h2>
    <input aria-label="회원 검색" style={field} placeholder="회원 아이디 · 실명 검색" value={search} onChange={e=>{setSearch(e.target.value);setTarget(null);orderChange()}}/>
    <div style={{maxHeight:300,overflowY:"auto",border:"1px solid #edf1f7",borderRadius:8}}>
     {data.members.map(m=><button type="button" key={m.id} onClick={()=>choose(m.id)} style={{display:"flex",textAlign:"left",gap:8,width:"100%",border:0,borderBottom:"1px solid #edf1f7",background:target===m.id?"#eaf2ff":"white",padding:12,cursor:"pointer",justifyContent:"space-between",alignItems:"center"}}>
      <span><strong>{m.legal_name||m.username}</strong><span style={{display:"block",fontSize:12,color:"#64748b"}}>{m.username}</span></span><span style={{fontSize:12,color:"#41546f"}}>₩{money(m.balance)}</span>
     </button>)}
     {!data.members.length&&<p style={{padding:14,fontSize:13,color:"#66758c"}}>{loading?"조회 중입니다.":"검색된 회원이 없습니다."}</p>}
    </div>
    {selected&&<div style={{fontSize:13,background:"#f3f7fd",padding:13,borderRadius:8,display:"grid",gap:6}}>
     <strong>{selected.legal_name||"회원"} ({selected.username})</strong>
     <span>원화 잔고: ₩{money(selected.balance)}</span>
     <span>보유 수량: {money(selected.holding?.qty||0)}주</span>
     <span>매도 가능: {money(available)}주 · 락업 {money(selected.holding?.locked_qty||0)}주</span>
    </div>}
   </section>
   <section style={{background:"#fff",border:"1px solid #dee5f0",borderRadius:12,padding:18,display:"grid",gap:13,alignContent:"start"}}>
    <h2 style={{fontSize:18,fontWeight:750}}>2. 주문 정보</h2>
    <div style={{display:"flex",gap:8}}>{(["BUY","SELL"] as const).map(x=><button type="button" key={x} onClick={()=>{setSide(x);orderChange()}} style={{...button,flex:1,background:side===x?(x==="BUY"?"#275ac1":"#b83246"):"#fff",color:side===x?"#fff":"#1f334e"}}>{x==="BUY"?"매수":"매도"}</button>)}</div>
    <label style={{fontSize:13,fontWeight:650}}>국내주식 종목코드<input style={{...field,marginTop:6}} inputMode="numeric" maxLength={6} value={symbol} onChange={e=>{setSymbol(e.target.value.replace(/\D/g,"").slice(0,6));orderChange()}} placeholder="예: 005930"/></label>
    <label style={{fontSize:13,fontWeight:650}}>주문 수량 (주)<input style={{...field,marginTop:6}} inputMode="numeric" value={qty} onChange={e=>{setQty(e.target.value.replace(/\D/g,"").slice(0,6));orderChange()}}/></label>
    <label style={{fontSize:13,fontWeight:650}}>체결 단가 방식<select style={{...field,marginTop:6}} value={priceMode} onChange={e=>{setPriceMode(e.target.value as "QUOTE"|"CUSTOM");orderChange()}}><option value="QUOTE">현재 기준 시세</option><option value="CUSTOM">관리자 지정 단가</option></select></label>
    {priceMode==="CUSTOM"&&<label style={{fontSize:13,fontWeight:650}}>지정 체결 단가 (원)<input style={{...field,marginTop:6}} type="number" min="1" max="10000000" step="1" value={manualPrice} onChange={e=>{setManualPrice(e.target.value);orderChange()}} placeholder="예: 65000"/></label>}
    <label style={{fontSize:13,fontWeight:650}}>체결 표시시각<select style={{...field,marginTop:6}} value={timeMode} onChange={e=>{setTimeMode(e.target.value as "NOW"|"CUSTOM");orderChange()}}><option value="NOW">실제 처리시각</option><option value="CUSTOM">관리자 지정시각 (한국시간)</option></select></label>
    {timeMode==="CUSTOM"&&<label style={{fontSize:13,fontWeight:650}}>지정 표시시각 (한국시간)<input style={{...field,marginTop:6}} type="datetime-local" step="1" value={manualTime} onChange={e=>{setManualTime(e.target.value);orderChange()}}/></label>}
    {(priceMode==="CUSTOM"||timeMode==="CUSTOM")&&<p style={{fontSize:12,color:"#7b5261",lineHeight:1.6}}>관리자 지정 거래는 실제 처리시각과 지정값을 구분해 보관합니다. 회원 잔액 및 보유 수량 제한은 그대로 적용됩니다.</p>}
    <div style={{background:"#f3f7fd",borderRadius:9,padding:12,fontSize:13,display:"grid",gap:5}}>
     {priceMode==="CUSTOM"?<><span>관리자 지정 체결 단가: <strong>{money(manualPrice||0)}원</strong></span><span>예상 거래금액: {money(Number(manualPrice||0)*Number(qty||0))}원</span><span style={{fontSize:12,color:"#895663"}}>현재 시세 제공 여부와 별도로 관리자 지정 단가로 내부 체결합니다.</span></>:data.quote?<><span>참고 시세: <strong>{money(data.quote.price)}원</strong></span><span>예상 거래금액: {money((priceMode==="CUSTOM"?Number(manualPrice||0):data.quote.price)*Number(qty||0))}원</span><span style={{fontSize:12,color:"#66758c"}}>{data.quote.marketStatus==="REGULAR_SESSION"?"정규장 시세":"정규장 외"} · {priceMode==="CUSTOM"?"관리자 지정 단가로 내부 정산":"서버 확인 시세로 결정"}</span></>:<span style={{color:"#8d4854"}}>{symbol.length===6?"시세 조회 불가 · 체결할 수 없습니다.":"종목코드를 입력해 주세요."}</span>}
    </div>
    <label style={{fontSize:13,fontWeight:650}}>관리자 처리 사유 (필수 · 10자 이상)<textarea rows={3} maxLength={500} style={{...field,marginTop:6,resize:"vertical"}} placeholder="체결 실패 원인, 회원의 주문 요청 근거, 확인 내역 등을 구체적으로 입력" value={reason} onChange={e=>setReason(e.target.value)}/></label>
    <button type="button" disabled={busy||!selected||!requestId||!data.enabled||(priceMode==="QUOTE"&&(!data.quote||data.quote.marketStatus!=="REGULAR_SESSION"))} onClick={()=>void submit()} style={{...button,background:side==="BUY"?"#275ac1":"#b83246",color:"#fff",opacity:busy||!selected||!data.enabled||(priceMode==="QUOTE"&&data.quote?.marketStatus!=="REGULAR_SESSION")?0.5:1,padding:14}}>{busy?"처리 중":"회원 계정 "+(side==="BUY"?"매수":"매도")+" 체결"}</button>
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
