"use client";
import {useEffect,useState} from "react";

/** Display-only KRX directory lookup. Never used to calculate a quote or execute a trade. */
const cache:Record<string,string>={};
const pending=new Map<string,Promise<void>>();

async function lookup(codes:string[]):Promise<void>{
 const needed=codes.filter(code=>!cache[code]);
 if(!needed.length)return;
 const key=needed.slice().sort().join(",");
 if(pending.has(key))return pending.get(key);
 const task=(async()=>{
  const r=await fetch("/api/stocks/catalog?codes="+encodeURIComponent(needed.join(",")),{cache:"no-store"});
  if(!r.ok)throw Error("STOCK_NAME_LOOKUP_UNAVAILABLE");
  const data=await r.json();
  const names=data?.names||{};
  for(const code of needed)if(typeof names[code]==="string"&&names[code].trim())cache[code]=names[code].trim();
 })();
 pending.set(key,task);
 try{await task}finally{pending.delete(key)}
}
export function useStockNames(codes:string[]){
 const key=Array.from(new Set(codes.filter(x=>/^[A-Z0-9]{6}$/.test(x)))).sort().join(",");
 const [names,setNames]=useState<Record<string,string>>({});
 useEffect(()=>{
  if(!key)return;
  let cancelled=false;
  const wanted=key.split(",");
  const hydrate=()=>{if(!cancelled)setNames(prev=>{const next={...prev};for(const code of wanted)if(cache[code])next[code]=cache[code];return next})};
  hydrate();
  void Promise.all(Array.from({length:Math.ceil(wanted.length/80)},(_,i)=>lookup(wanted.slice(i*80,i*80+80)).catch(()=>{}))).then(hydrate);
  return()=>{cancelled=true};
 },[key]);
 return names;
}
