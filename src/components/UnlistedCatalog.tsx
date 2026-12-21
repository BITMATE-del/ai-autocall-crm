"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import "./UnlistedCatalog.css";
type Stock={id:string;code:string;name:string;type:string;stage:string;category:string;english_name:string;source_asof:string|null;logo_url:string|null;offer_min:string;offer_max:string};
type Catalog={count:number;page:number;limit:number;items:Stock[]};
const labels:Record<string,string>={UNLISTED:"비상장",IPO:"공모주",PRE_IPO:"상장예정주"};
export default function UnlistedCatalog(){
 const [term,setTerm]=useState(""),[search,setSearch]=useState(""),[kind,setKind]=useState(""),[page,setPage]=useState(1),[data,setData]=useState<Catalog|null>(null),[loading,setLoading]=useState(true),[err,setErr]=useState("");
 useEffect(()=>{const abort=new AbortController();setLoading(true);setErr("");const qs=new URLSearchParams({q:search,type:kind,page:String(page),limit:"20"});
 fetch("/api/unlisted/catalog?"+qs,{cache:"no-store",signal:abort.signal}).then(async r=>{const j=await r.json();if(!r.ok)throw Error(j.error||"목록 조회 실패");setData(j);setLoading(false)}).catch(e=>{if(!abort.signal.aborted){setErr("종목 목록을 가져오지 못했습니다.");setLoading(false)}});return()=>abort.abort()},[search,kind,page]);
 const pages=Math.max(1,Math.ceil((data?.count||0)/20));
 return <section className="uc-section" aria-label="비상장 종목 전체 목록">
  <div className="uc-heading"><div><h2>비상장·IPO 전체 종목</h2><p>등록된 종목을 이름 또는 종목코드로 검색할 수 있습니다.</p></div><strong>{data?data.count.toLocaleString("ko-KR"):"—"}개 종목</strong></div>
  <form className="uc-search" onSubmit={e=>{e.preventDefault();setPage(1);setSearch(term.trim())}}>
   <input aria-label="종목 검색" placeholder="기업명·종목코드 검색" value={term} onChange={e=>setTerm(e.target.value)}/><button type="submit">검색</button>
  </form>
  <div className="uc-filters">{[["","전체"],["UNLISTED","비상장"],["IPO","공모주"],["PRE_IPO","상장예정주"]].map(([v,t])=><button key={v} className={kind===v?"active":""} onClick={()=>{setKind(v);setPage(1)}} type="button">{t}</button>)}</div>
  {loading?<p className="uc-muted">종목을 조회하고 있습니다.</p>:err?<p className="uc-error">{err}</p>:data?.items.length===0?<p className="uc-muted">검색된 종목이 없습니다.</p>:<div className="uc-list">{data?.items.map(s=><div key={s.id} className="uc-row">
   <div className="uc-name">{s.logo_url?<img src={s.logo_url} alt="" loading="lazy" referrerPolicy="no-referrer"/>:<span className="uc-letter">{s.name.charAt(0)}</span>}<div><strong>{s.name}</strong><small>{s.code}{s.english_name?" · "+s.english_name:""}</small></div></div>
   <div className="uc-category">{s.category||"기타"}</div><div className="uc-type">{labels[s.type]||"비상장"}</div><Link className="uc-inbound-btn" href={"/unlisted/inbound?code="+encodeURIComponent(s.code)}>입고신청</Link>
  </div>)}</div>}
  {pages>1&&<div className="uc-pages"><button disabled={page<=1||loading} type="button" onClick={()=>setPage(p=>p-1)}>이전</button><span>{page.toLocaleString("ko-KR")} / {pages.toLocaleString("ko-KR")}</span><button disabled={page>=pages||loading} type="button" onClick={()=>setPage(p=>p+1)}>다음</button></div>}
 </section>
}