"use client";
import {useEffect,useRef,useState} from "react";
import {createChart,CandlestickSeries,HistogramSeries,ColorType,type IChartApi,type ISeriesApi,type UTCTimestamp} from "lightweight-charts";
type Candle={time:number;open:number;high:number;low:number;close:number;volume:number};
const timeframes=[["1m","1분"],["3m","3분"],["5m","5분"],["15m","15분"],["1h","1시간"],["4h","4시간"],["1d","일봉"]] as const;
const valid=(x:Candle)=>Number.isSafeInteger(x.time)&&x.time>1000000000&&x.open>0&&x.close>0&&x.high>=Math.max(x.open,x.close)&&x.low<=Math.min(x.open,x.close)&&Number.isFinite(x.volume);
const sorted=(rows:Candle[])=>[...new Map(rows.filter(valid).map(x=>[x.time,x])).values()].sort((a,b)=>a.time-b.time);
export default function CfdHistoryChart({symbol}:{symbol:string}){
 const [interval,setIntervalValue]=useState("1m");
 const [nasdaqStatus,setNasdaqStatus]=useState("");
 const [moreHistory,setMoreHistory]=useState(false),[loadingHistory,setLoadingHistory]=useState(false);
 const olderRef=useRef<(()=>Promise<void>)|null>(null);
 const holder=useRef<HTMLDivElement>(null),chart=useRef<IChartApi|null>(null),series=useRef<ISeriesApi<"Candlestick">|null>(null),volume=useRef<ISeriesApi<"Histogram">|null>(null),last=useRef<Candle|null>(null);
 useEffect(()=>{
  const el=holder.current;if(!el)return;
  const isNasdaq=symbol==="NQ";
  setNasdaqStatus(isNasdaq?"나스닥 과거 차트를 불러오는 중입니다.":"");
  setMoreHistory(false);setLoadingHistory(false);
  const ch=createChart(el,{width:Math.max(200,el.clientWidth),height:Math.max(310,el.clientHeight),layout:{background:{type:ColorType.Solid,color:"#fff"},textColor:"#66758b",fontSize:11},grid:{vertLines:{color:"#f1f3f7"},horzLines:{color:"#f1f3f7"}},timeScale:{timeVisible:interval!=="1d",secondsVisible:false,borderVisible:false},rightPriceScale:{borderVisible:false},crosshair:{mode:1}});
  const candles=ch.addSeries(CandlestickSeries,{upColor:"#e65a72",downColor:"#4b79d8",borderUpColor:"#e65a72",borderDownColor:"#4b79d8",wickUpColor:"#e65a72",wickDownColor:"#4b79d8"});
  const hist=ch.addSeries(HistogramSeries,{priceScaleId:"volume",priceFormat:{type:"volume"},priceLineVisible:false,lastValueVisible:false});ch.priceScale("volume").applyOptions({scaleMargins:{top:.83,bottom:0}});
  chart.current=ch;series.current=candles;volume.current=hist;last.current=null;
  let cancelled=false,busy=false,initialized=false,loadingOlder=false,hasOlder=false,loadedContract="",allBars:Candle[]=[];
  const apply=(values:Candle[],keepView:boolean)=>{
   const visible=keepView?ch.timeScale().getVisibleRange():null;
   candles.setData(values.map(b=>({time:b.time as UTCTimestamp,open:b.open,high:b.high,low:b.low,close:b.close})));
   hist.setData(values.map(b=>({time:b.time as UTCTimestamp,value:b.volume,color:b.close>=b.open?"#efb4be":"#b5c8ee"})));
   if(visible)ch.timeScale().setVisibleRange(visible);
   else ch.timeScale().setVisibleLogicalRange({from:Math.max(0,values.length-110),to:values.length+4});
  };
  const loadOlder=async(pages=1)=>{
   if(!isNasdaq||cancelled||loadingOlder||!initialized||!hasOlder||!loadedContract||!allBars.length)return;
   loadingOlder=true;setLoadingHistory(true);
   try{
    for(let n=0;n<pages&&hasOlder&&!cancelled;n++){
     const oldest=allBars[0].time;
     const params=new URLSearchParams({interval,before:String(oldest),contract:loadedContract});
     const res=await fetch("/api/futures/nasdaq/candles?"+params,{cache:"no-store",signal:AbortSignal.timeout(25000)});
     if(!res.ok)throw Error("HISTORY_UNAVAILABLE");
     const data=await res.json();
     if(data.contract!==loadedContract)throw Error("CONTRACT_CHANGED");
     const incoming=sorted((data.candles||[]) as Candle[]).filter(b=>b.time<oldest);
     if(!incoming.length){hasOlder=false;setMoreHistory(false);break}
     allBars=sorted([...incoming,...allBars]);
     apply(allBars,true);
     hasOlder=Boolean(data.hasMore);setMoreHistory(hasOlder);
    }
   }catch{if(!cancelled)setNasdaqStatus("이전 과거봉을 불러오지 못했습니다. 다시 시도해 주세요.")}
   finally{loadingOlder=false;if(!cancelled)setLoadingHistory(false)}
  };
  olderRef.current=()=>loadOlder(1);
  const load=async()=>{
   if(cancelled||busy||document.visibilityState==="hidden")return;busy=true;
   try{
    const endpoint=isNasdaq?"/api/futures/nasdaq/candles?interval="+interval:"/api/crypto/candles?symbol="+encodeURIComponent(symbol)+"&interval="+interval;
    const res=await fetch(endpoint+(initialized?"&latest=1":""),{cache:"no-store",signal:AbortSignal.timeout(initialized?12000:28000)});
    if(!res.ok)throw Error("CHART_UNAVAILABLE");
    const data=await res.json(),values=sorted((data.candles||[]) as Candle[]);
    if(!values.length)throw Error("NO_HISTORY");
    if(isNasdaq&&initialized&&loadedContract&&data.contract!==loadedContract){initialized=false;allBars=[];hasOlder=false;return}
    if(isNasdaq&&data.contract)loadedContract=data.contract;
    if(!initialized){
     allBars=values;apply(allBars,false);initialized=true;
     if(isNasdaq){hasOlder=Boolean(data.hasMore);setMoreHistory(hasOlder);setNasdaqStatus("");if(hasOlder)void loadOlder(2)}
    }else{
     const newest=values[values.length-1],previous=last.current;
     const period=interval==="1m"?60:interval==="3m"?180:interval==="5m"?300:interval==="15m"?900:interval==="1h"?3600:interval==="4h"?14400:86400;
     if(previous&&newest.time-previous.time>period*3){initialized=false;return}
     if(!previous||newest.time>=previous.time){
      candles.update({time:newest.time as UTCTimestamp,open:newest.open,high:newest.high,low:newest.low,close:newest.close});
      hist.update({time:newest.time as UTCTimestamp,value:newest.volume,color:newest.close>=newest.open?"#efb4be":"#b5c8ee"});
      if(isNasdaq){if(allBars.at(-1)?.time===newest.time)allBars[allBars.length-1]=newest;else if(!allBars.length||newest.time>allBars[allBars.length-1].time)allBars.push(newest)}
     }
    }
    last.current=values[values.length-1];
   }catch{if(isNasdaq&&!cancelled&&!initialized)setNasdaqStatus("나스닥 과거봉을 불러오는 중입니다.")}
   finally{busy=false}
  };
  const onVisible=(range:{from:number;to:number}|null)=>{if(isNasdaq&&range&&range.from<90&&hasOlder&&!loadingOlder&&initialized)void loadOlder(1)};
  ch.timeScale().subscribeVisibleLogicalRangeChange(onVisible);
  void load();const timer=setInterval(()=>void load(),10000);
  const resume=()=>{if(document.visibilityState==="visible")void load()};
  document.addEventListener("visibilitychange",resume);
  const resize=new ResizeObserver(()=>ch.applyOptions({width:Math.max(200,el.clientWidth),height:Math.max(310,el.clientHeight)}));resize.observe(el);
  return()=>{cancelled=true;olderRef.current=null;clearInterval(timer);document.removeEventListener("visibilitychange",resume);ch.timeScale().unsubscribeVisibleLogicalRangeChange(onVisible);resize.disconnect();ch.remove();chart.current=null;series.current=null;volume.current=null};
 },[symbol,interval]);
 return <div className="cfdHistoricalChart">
  <div className="cfdChartControls" role="group" aria-label="차트 봉 간격">{timeframes.map(([id,label])=><button type="button" key={id} className={interval===id?"selected":""} onClick={()=>setIntervalValue(id)}>{label}</button>)}</div>
  <div ref={holder} className="cfdCandleCanvas" style={{height:400,width:"100%",minWidth:0}}/>
  {symbol==="NQ"&&<div className="cfdNasdaqHistoryActions">{moreHistory&&<button type="button" disabled={loadingHistory} onClick={()=>void olderRef.current?.()}>{loadingHistory?"과거봉 불러오는 중":"이전 과거봉 더 보기"}</button>}{nasdaqStatus&&<p className="cfdNasdaqChartPending" role="status">{nasdaqStatus}</p>}</div>}
 </div>;
}
