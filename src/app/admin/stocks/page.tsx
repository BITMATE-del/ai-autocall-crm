"use client";
import {useEffect,useState} from "react";
import Link from "next/link";

type ListedStock={code:string;name:string;market:string};
export default function StockCatalogAdmin(){
 const [query,setQuery]=useState(""),[page,setPage]=useState(1),[rows,setRows]=useState<ListedStock[]>([]),[total,setTotal]=useState(0),[source,setSource]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 useEffect(()=>{
  const controller=new AbortController();
  const timer=setTimeout(async()=>{
   setBusy(true);setError("");
   try{
    const response=await fetch("/api/stocks/catalog?"+new URLSearchParams({q:query,page:String(page)}),{cache:"no-store",signal:controller.signal});
    if(!(response.headers.get("content-type")||"").includes("application/json"))throw Error("종목 조회 경로가 연결되지 않았습니다.");
    const data=await response.json();
    if(!response.ok)throw Error(data.message||data.error||"종목 조회 실패");
    if(!controller.signal.aborted){setRows(Array.isArray(data.items)?data.items:[]);setTotal(Number(data.total||0));setSource(data.source||"");}
   }catch(e){if(!controller.signal.aborted){setRows([]);setTotal(0);setError(e instanceof Error?e.message:"종목 조회 실패");}}
   finally{if(!controller.signal.aborted)setBusy(false)}
  },250);
  return()=>{clearTimeout(timer);controller.abort()};
 },[query,page]);
 const field={border:"1px solid #dce3ec",background:"#fff",color:"#172338",borderRadius:8,padding:"11px 13px"};
 return <main style={{padding:"clamp(16px,3vw,28px)",background:"#f4f6f9",color:"#172338",minHeight:"70vh"}}>
  <h1 style={{fontSize:23,fontWeight:800,marginBottom:8}}>국내주식 종목 조회</h1>
  <p style={{fontSize:13,color:"#64748b",marginBottom:20}}>상장 종목코드와 이름을 확인합니다. 종목 목록은 외부 공식·공개 자료 기준이며, 여기서 임의로 거래가능 종목을 만들거나 시세를 변경하지 않습니다.</p>
  <div style={{display:"flex",gap:10,flexWrap:"wrap",marginBottom:14}}>
   <input aria-label="종목명·코드 검색" value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}} placeholder="한글·영문 종목명 또는 6자리 코드" style={{...field,flex:"1 1 240px"}}/>
   <Link href="/admin/stock-events" style={{...field,textDecoration:"none",fontWeight:700}}>주식 이벤트 지급</Link>
   <Link href="/admin/purchase-corrections?kind=STOCK" style={{...field,textDecoration:"none",fontWeight:700}}>보유종목 관리</Link>
  </div>
  {error&&<p role="alert" style={{color:"#a33b48",padding:12,background:"#fff1f2",borderRadius:8}}>{error}</p>}
  <p style={{fontSize:12,color:"#64748b",marginBottom:9}}>{busy?"종목 조회 중":total.toLocaleString("ko-KR")+"개 조회"} · {source||"목록 출처 확인 중"}</p>
  <div style={{overflowX:"auto",border:"1px solid #dce3ec",borderRadius:10,background:"#fff"}}>
   <table style={{width:"100%",borderCollapse:"collapse",fontSize:14}}>
    <thead><tr>{["종목코드","종목명","시장"].map(t=><th key={t} style={{textAlign:"left",padding:12,borderBottom:"1px solid #dce3ec"}}>{t}</th>)}</tr></thead>
    <tbody>{rows.map(item=><tr key={item.code}><td style={{padding:12,borderBottom:"1px solid #edf1f5",fontWeight:700}}>{item.code}</td><td style={{padding:12,borderBottom:"1px solid #edf1f5"}}>{item.name}</td><td style={{padding:12,borderBottom:"1px solid #edf1f5"}}>{item.market}</td></tr>)}</tbody>
   </table>
   {!busy&&!rows.length&&!error&&<p style={{padding:15,color:"#64748b"}}>일치하는 종목이 없습니다.</p>}
  </div>
  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,marginTop:16}}>
   <button disabled={busy||page===1} onClick={()=>setPage(p=>Math.max(1,p-1))} style={field}>이전</button>
   <span style={{fontSize:13}}>{page} / {Math.max(1,Math.ceil(total/100))} 페이지</span>
   <button disabled={busy||page*100>=total} onClick={()=>setPage(p=>p+1)} style={field}>다음</button>
  </div>
 </main>;
}
