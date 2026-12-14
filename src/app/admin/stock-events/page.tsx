"use client";
import {useStockNames} from "@/lib/use-stock-names";
import {useEffect,useState} from "react";
type Member={id:string;username:string;email:string};type Grant={id:string;event_name:string;event_key:string;username:string;symbol:string;granted_qty:string;available_qty:string;granted_at:string;lockup_days:number;reversed_at:string|null};
const input={width:"100%",padding:11,borderRadius:8,border:"1px solid #dce3ec",background:"#f9fbff",color:"#172338"};
export default function StockEvents(){
 const[members,setMembers]=useState<Member[]>([]),[selected,setSelected]=useState<string[]>([]),[grants,setGrants]=useState<Grant[]>([]),[search,setSearch]=useState(""),[symbol,setSymbol]=useState("005930"),[qty,setQty]=useState("1"),[eventName,setEventName]=useState("신규 회원 가입 이벤트"),[eventKey,setEventKey]=useState(""),[unitCost,setUnitCost]=useState("0"),[lockupDays,setLockupDays]=useState("21"),[notifyMember,setNotifyMember]=useState(true),[notificationTitle,setNotificationTitle]=useState("주식 이벤트 지급 완료"),[notificationBody,setNotificationBody]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[rowFeedback,setRowFeedback]=useState<Record<string,{ok:boolean;text:string}>>({});
 async function load(q=search){try{const r=await fetch("/api/admin/stock-events?q="+encodeURIComponent(q),{cache:"no-store"});const j=await r.json();if(!r.ok)throw Error(j.error);setMembers(j.members||[]);setGrants(j.grants||[])}catch(e){setMessage(String(e))}}
 useEffect(()=>{setEventKey("EVENT-"+crypto.randomUUID());void load("")},[]);
 const stockNames=useStockNames([symbol.toUpperCase(),...grants.map(g=>g.symbol)]);
 const stockLabel=(code:string)=>stockNames[code]?stockNames[code]+" ("+code+")":code;
 const toggle=(id:string)=>setSelected(x=>x.includes(id)?x.filter(y=>y!==id):[...x,id]);
 async function grant(){if(busy||selected.length===0)return;setBusy(true);setMessage("");try{const r=await fetch("/api/admin/stock-events",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({userIds:selected,symbol,qty,eventName,eventKey,notifyMember,notificationTitle,notificationBody,unitCostKrw:unitCost,lockupDays})});const j=await r.json();if(!r.ok)throw Error(j.error);setMessage("지급 성공 "+j.success+"명 · 실패/중복 "+j.failed+"명");if(j.results?.some((x:{status:string})=>x.status==="FAILED")){setSelected((j.results||[]).filter((x:{status:string})=>x.status==="FAILED").map((x:{userId:string})=>x.userId))}else{setSelected([]);setEventKey("EVENT-"+crypto.randomUUID())}await load()}catch(e){setMessage(String(e))}finally{setBusy(false)}}
 async function reverse(id:string){
  if(busy||!window.confirm("해당 이벤트 지급을 취소하고 회원 보유주식에서 회수하시겠습니까?"))return;
  setBusy(true);setRowFeedback(prev=>({...prev,[id]:{ok:false,text:"지급 취소 처리 중..."}}));setMessage("");
  try{
   const r=await fetch("/api/admin/stock-events",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({grantId:id}),cache:"no-store"});
   const j=await r.json().catch(()=>({error:"INVALID_SERVER_RESPONSE"}));
   if(!r.ok){
    const detail:Record<string,string>={
     EVENT_SHARES_ALREADY_USED_REVIEW_REQUIRED:"이미 매도된 이벤트 주식이 있어 자동으로 회수할 수 없습니다.",
     EVENT_POSITION_ADJUSTED_MANUAL_REVIEW_REQUIRED:"관리자가 보정한 주식 수량이 거래기록과 일치하는지 확인이 필요합니다.",EVENT_POSITION_LEDGER_REVIEW_REQUIRED:"관리자 수량 보정 후 현재 잔고가 실제 매수·매도 및 지급내역과 일치하지 않아 회수할 수 없습니다.",
     INSUFFICIENT_SHARES_FOR_REVERSAL:"회원 보유주식이 지급수량보다 적어 회수할 수 없습니다.",
     EVENT_COST_BASIS_REVIEW_REQUIRED:"회원 보유주식의 원가가 지급원가보다 작아 확인이 필요합니다.",
     ALREADY_REVERSED:"이미 회수 완료된 지급입니다.",
     POSITION_CHANGED_RETRY:"다른 거래와 수량이 변경됐습니다. 새로고침 후 다시 시도해 주세요.",
     INVALID_ORIGIN:"접속 주소 검증에 실패했습니다. 현재 관리자 도메인에서 다시 로그인해 주세요.",
     PERMISSION_DENIED:"이벤트 지급취소 권한이 없습니다.",
     OUT_OF_SCOPE:"담당 회원 범위에 포함되지 않은 지급입니다."
    };
    throw Error((detail[j.error]||j.message||j.error||"지급 취소 실패")+" (HTTP "+r.status+")");
   }
   if(j.ok!==true||j.status!=="REVERSED"||!Number.isSafeInteger(Number(j.remainingQty))){throw Error("회수 결과를 확인할 수 없습니다. 지급내역을 다시 조회해 주세요.")}
   const result="회수 완료 · "+stockLabel(j.symbol)+" "+Number(j.reversedQty).toLocaleString("ko-KR")+"주 · 잔여 보유 "+Number(j.remainingQty).toLocaleString("ko-KR")+"주";
   setRowFeedback(prev=>({...prev,[id]:{ok:true,text:result}}));
   setMessage(result);
   await load();
  }catch(e){
   const text=e instanceof Error?e.message:"지급취소 처리 실패";
   setRowFeedback(prev=>({...prev,[id]:{ok:false,text}}));
   setMessage("지급 취소 실패 · "+text);
  }finally{setBusy(false)}
 }

 return <main style={{background:"#f4f6f9",color:"#172338",padding:"clamp(16px,3vw,28px)",borderRadius:14,minHeight:"75vh"}}><h1 style={{fontSize:24,fontWeight:800,marginBottom:8}}>주식 이벤트 지급</h1><p style={{color:"#64748b",fontSize:13,marginBottom:22}}>META5FT 주식 이벤트 지급 · 기존 보유종목에는 주수가 합산됩니다. 실제 증권 소유권 지급이 아닙니다.</p>
 {message&&<p role="status" style={{padding:12,background:"#f4f6f9",borderRadius:8,marginBottom:12}}>{message}</p>}
 <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,300px),1fr))",gap:22}}>
 <section style={{background:"#ffffff",padding:18,borderRadius:12}}><h2 style={{fontWeight:700,marginBottom:12}}>대상 회원 선택 <span style={{color:"#52677e"}}>{selected.length}명</span></h2><input placeholder="회원 아이디 · 이메일" value={search} onChange={e=>{setSearch(e.target.value);void load(e.target.value)}} style={input}/><div style={{maxHeight:240,overflowY:"auto",marginTop:10}}>{members.map(m=><label key={m.id} style={{display:"flex",gap:10,alignItems:"center",padding:"9px 5px",borderBottom:"1px solid #dce3ec",cursor:"pointer"}}><input type="checkbox" checked={selected.includes(m.id)} onChange={()=>toggle(m.id)}/><span>{m.username}<small style={{display:"block",color:"#64748b"}}>{m.email}</small></span></label>)}</div></section>
 <section style={{background:"#ffffff",padding:18,borderRadius:12,display:"grid",gap:13}}><h2 style={{fontWeight:700}}>이벤트 지급 정보</h2><label>국내주식 종목코드 {stockNames[symbol.toUpperCase()]&&<span style={{fontWeight:700,color:"#1e477a"}}>· {stockNames[symbol.toUpperCase()]}</span>}<input value={symbol} onChange={e=>setSymbol(e.target.value.replace(/[^a-zA-Z0-9]/g,"").slice(0,6))} maxLength={6} autoCapitalize="off" autoComplete="off" placeholder="숫자·영문 포함 6자리 종목코드" style={input}/></label><label>지급 수량 (주)<input value={qty} inputMode="numeric" onChange={e=>setQty(e.target.value.replace(/\D/g,"").slice(0,6))} style={input}/></label><label>이벤트 지급 평단가 (원)<input inputMode="numeric" value={Number(unitCost||0).toLocaleString("ko-KR")} onChange={e=>setUnitCost(e.target.value.replace(/\D/g,"").slice(0,10))} placeholder="예: 75,000" style={input}/></label><label>락업기간 (일)<input type="number" min={0} max={3650} step={1} value={lockupDays} onChange={e=>setLockupDays(e.target.value.replace(/\D/g,"").slice(0,4))} placeholder="0~3650" style={input}/><small style={{display:"block",color:"#64748b",marginTop:5}}>0일은 즉시 매도 가능 · 21일은 기존 기본값 · 지급 시점부터 적용됩니다.</small></label><label>이벤트명<input value={eventName} onChange={e=>setEventName(e.target.value)} style={input}/></label><label style={{display:"flex",alignItems:"center",gap:10,cursor:"pointer",padding:"7px 2px"}}><input type="checkbox" checked={notifyMember} onChange={e=>setNotifyMember(e.target.checked)} style={{width:18,height:18,accentColor:"#3468ba"}}/><span>지급 쪽지 발송 <small style={{display:"block",color:"#64748b"}}>체크하면 회원에게 아래 지정한 제목과 내용으로 알립니다.</small></span></label><div style={{display:notifyMember?"grid":"none",gap:12,padding:16,background:"#f4f7fc",border:"1px solid #d9e5f5",borderRadius:10}}><strong style={{color:"#172b52",fontSize:14}}>회원 알림 문구 설정</strong><label>회원 알림 제목<input maxLength={80} value={notificationTitle} onChange={e=>setNotificationTitle(e.target.value)} placeholder="주식 이벤트 지급 완료" style={input}/></label><label>회원 알림 내용<textarea maxLength={600} rows={4} value={notificationBody} onChange={e=>setNotificationBody(e.target.value)} placeholder={"예: 이벤트 참여 감사합니다. 지급된 주식은 내 자산에서 확인하실 수 있습니다."} style={{...input,resize:"vertical"}}/></label><small style={{color:"#64748b"}}>비워두면 기존 기본 안내문이 표시됩니다. 선택한 회원에게 동일한 알림이 전달됩니다.</small></div><button disabled={busy||!selected.length||!/^[a-zA-Z0-9]{6}$/.test(symbol)||!qty||!unitCost||eventKey.length<3||!lockupDays.length||!Number.isInteger(Number(lockupDays))||Number(lockupDays)>3650} onClick={grant} style={{padding:13,borderRadius:9,background:"#3468ba",color:"white",fontWeight:750,opacity:busy||!selected.length||!/^[a-zA-Z0-9]{6}$/.test(symbol)||!qty||!unitCost||eventKey.length<3||!lockupDays.length||!Number.isInteger(Number(lockupDays))||Number(lockupDays)>3650?0.45:1,cursor:busy||!selected.length||!/^[a-zA-Z0-9]{6}$/.test(symbol)||!qty||!unitCost||eventKey.length<3||!lockupDays.length||!Number.isInteger(Number(lockupDays))||Number(lockupDays)>3650?"not-allowed":"pointer"}}>{busy?"지급 처리 중...":`선택한 ${selected.length}명에게 지급`}</button></section></div>
 <h2 style={{fontWeight:750,margin:"28px 0 12px"}}>최근 지급 내역</h2><div style={{display:"grid",gap:9}}>{grants.map(g=><article key={g.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap",padding:13,background:"#ffffff",borderRadius:9}}><div><strong>{g.username} · {stockLabel(g.symbol)} · {g.granted_qty}주</strong><div style={{color:"#64748b",fontSize:12}}>{g.event_name} · {new Date(g.granted_at).toLocaleString("ko-KR")} · {g.reversed_at?"회수 완료 · "+new Date(g.reversed_at).toLocaleString("ko-KR"):Number(g.available_qty)>0&&Date.now()<new Date(g.granted_at).getTime()+Number(g.lockup_days)*86400000?"판매 제한 · "+new Date(new Date(g.granted_at).getTime()+Number(g.lockup_days)*86400000).toLocaleDateString("ko-KR")+" 해제":Number(g.lockup_days)===0?"락업 없음":"판매 제한 종료"}</div>{rowFeedback[g.id]&&<div role="status" aria-live="polite" style={{marginTop:8,padding:"9px 11px",maxWidth:520,borderRadius:7,background:rowFeedback[g.id].ok?"#e9f8ee":"#fff1f2",color:rowFeedback[g.id].ok?"#166534":"#a12437",fontSize:13,fontWeight:650,whiteSpace:"normal",overflowWrap:"anywhere"}}>{rowFeedback[g.id].text}</div>}</div><button type="button" disabled={busy||!!g.reversed_at||Number(g.available_qty)!==Number(g.granted_qty)||Number(g.available_qty)===0} onClick={()=>void reverse(g.id)} style={{padding:"8px 12px",border:"1px solid #cbd5e1",borderRadius:7,opacity:Number(g.available_qty)===Number(g.granted_qty)&&Number(g.available_qty)>0?1:0.5}}>{g.reversed_at?"회수 완료":"지급 취소"}</button></article>)}</div></main>
}
