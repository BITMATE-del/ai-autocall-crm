import {getKisStockDirectory} from "@/lib/kis-stock-directory";
import {NextResponse} from "next/server";
export const dynamic="force-dynamic";
type SymbolInfo={code:string;name:string;market:string};
let cache:{at:number;items:SymbolInfo[]}|undefined;
const normalizeSearch=(value:string)=>value.normalize("NFKC").toLocaleLowerCase("en-US").replace(/[\s._·()-]+/g,"");
// KRX KIND 신규상장 공시(2026-12-16), 거래 개시 2026-12-18.
// Listing facts only; never substitute a quote or imply order availability.
const verifiedNewListings:SymbolInfo[]=[{code:"0012G0",name:"다비오",market:"KOSDAQ"}];
function withVerifiedListings(items:SymbolInfo[]):SymbolInfo[]{
 const byCode=new Map(items.map(item=>[item.code,item]));
 for(const item of verifiedNewListings)if(!byCode.has(item.code))byCode.set(item.code,item);
 return [...byCode.values()];
}
function matchesStock(info:SymbolInfo,query:string){
 const normalized=normalizeSearch(query);
 if(!normalized)return true;
 return normalizeSearch(info.code).includes(normalized)||normalizeSearch(info.name).includes(normalized);
}
/** Official KRX KIND listed-corporation export. This is a reference list, NOT tradeable status/quotes. */
async function catalog(){
 if(cache&&Date.now()-cache.at<10*60000)return cache.items;
 const res=await fetch("https://aikstockdata.com/data/public/quotes.json",{headers:{Accept:"application/json"},signal:AbortSignal.timeout(9500),cache:"no-store"});
 if(!res.ok)throw Error("STOCK_DIRECTORY_UNAVAILABLE");
 const payload=await res.json();
 const rows=Array.isArray(payload?.items)?payload.items:[];
 const items:SymbolInfo[]=rows.map((x:any)=>({code:String(x["종목코드"]||"").padStart(6,"0"),name:String(x["종목명"]||""),market:String(x.mrktCtg||"")})).filter((x:SymbolInfo)=>/^[A-Z0-9]{6}$/.test(x.code)&&x.name.length>0&&x.name.length<100&&(x.market==="KOSPI"||x.market==="KOSDAQ"));
 if(items.length<1000)throw Error("STOCK_DIRECTORY_INCOMPLETE");
 cache={at:Date.now(),items};return items;
}
export async function GET(req:Request){
 const u=new URL(req.url),query=(u.searchParams.get("q")||"").trim().slice(0,60);
 const requestedCodes=u.searchParams.get("codes");
 const codes=requestedCodes===null?null:[...new Set(requestedCodes.split(",").map(x=>x.trim().toUpperCase()).filter(x=>/^[A-Z0-9]{6}$/.test(x)))].slice(0,100);
 const page=Math.max(1,Math.min(100,Number(u.searchParams.get("page")||"1")||1));
 try{
  let all:SymbolInfo[]=[],source="";
  if(process.env.KM_STOCK_QUOTE_PROVIDER==="KIS"){
   try{all=await getKisStockDirectory();source="KIS_OFFICIAL_MASTER"}
   catch(e){console.warn("KIS_MASTER_FALLBACK",e instanceof Error?e.message:"UNAVAILABLE");all=await catalog();source="PUBLIC_DIRECTORY_FALLBACK"}
  }else{
   try{all=await catalog();source="PUBLIC_DIRECTORY"}
   catch(e){console.warn("PUBLIC_DIRECTORY_FALLBACK",e instanceof Error?e.message:"UNAVAILABLE");all=await getKisStockDirectory();source="KIS_OFFICIAL_MASTER_FALLBACK"}
  }
  all=withVerifiedListings(all);
  if(codes!==null){
   const requested=new Set(codes.map(code=>code==="0035SO"?"0035S0":code));
   let found=all.filter(x=>requested.has(x.code));
   const missing=[...requested].filter(code=>!found.some(x=>x.code===code));
   if(missing.length&&source!=="KIS_OFFICIAL_MASTER"){
    try{const master=await getKisStockDirectory();found=withVerifiedListings([...found,...master.filter(x=>missing.includes(x.code))]);}
    catch{/* Keep verified records; never invent other codes. */}
   }
   const names:Record<string,string>=Object.fromEntries(found.filter(x=>requested.has(x.code)).map(x=>[x.code,x.name]));
   if(codes.includes("0035SO")&&names["0035S0"])names["0035SO"]=names["0035S0"];
   return NextResponse.json({names,source},{headers:{"Cache-Control":"private, max-age=60"}});
  }
  let rows=query?all.filter(x=>matchesStock(x,query)):all;
  // Public listing feeds often lag immediately after IPO. Search KIS even when the
  // query is Hangul (e.g. 다비오), not only when it contains Latin letters.
  if(query&&rows.length===0&&source!=="KIS_OFFICIAL_MASTER"){
   try{const master=await getKisStockDirectory();rows=withVerifiedListings(master).filter(x=>matchesStock(x,query));if(rows.length)source="KIS_OFFICIAL_MASTER_FALLBACK";}
   catch{/* Preserve verified listing facts on provider outage. */}
  }
  return NextResponse.json({source,quoteAvailable:false,total:rows.length,page,items:rows.slice((page-1)*100,page*100)},{headers:{"Cache-Control":"public, max-age=60"}});
 }catch{
  // A known KRX listing is still searchable while the full directory is offline.
  const rows=query?verifiedNewListings.filter(x=>matchesStock(x,query)): [];
  if(query&&rows.length)return NextResponse.json({source:"KRX_VERIFIED_NEW_LISTINGS",quoteAvailable:false,total:rows.length,page,items:rows},{headers:{"Cache-Control":"no-store"}});
  return NextResponse.json({error:"STOCK_CATALOG_UNAVAILABLE",message:"상장 종목 명단을 불러올 수 없습니다. 기존 샘플을 전체 종목으로 표시하지 않습니다."},{status:503});
 }
}
