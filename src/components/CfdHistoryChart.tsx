"use client";
import {useEffect,useRef,useState} from "react";
import {createChart,CandlestickSeries,HistogramSeries,ColorType,type IChartApi,type ISeriesApi,type UTCTimestamp} from "lightweight-charts";
type Candle={time:number;open:number;high:number;low:number;close:number;volume:number};
const timeframes=[["1m","1분"],["3m","3분"],["5m","5분"],["15m","15분"],["1h","1시간"],["4h","4시간"],["1d","일봉"]] as const;
export default function CfdHistoryChart({symbol}:{symbol:string}){
 const [interval,setIntervalValue]=useState("1m");const [nasdaqStatus,setNasdaqStatus]=useState("차트를 불러오는 중입니다.");
 const holder=useRef<HTMLDivElement>(null),chart=useRef<IChartApi|null>(null),series=useRef<ISeriesApi<"Candlestick">|null>(null),volume=useRef<ISeriesApi<"Histogram">|null>(null),last=useRef<Candle|null>(null);
 useEffect(()=>{
  const el=holder.current;if(!el)return;
  const ch=createChart(el,{width:Math.max(200,el.clientWidth),height:Math.max(310,el.clientHeight),layout:{background:{type:ColorType.Solid,color:"#fff"},textColor:"#66758b",fontSize:11},grid:{vertLines:{color:"#f1f3f7"},horzLines:{color:"#f1f3f7"}},timeScale:{timeVisible:interval!=="1d",secondsVisible:false,borderVisible:false},rightPriceScale:{borderVisible:false},crosshair:{mode:1}});
  const candles=ch.addSeries(CandlestickSeries,{upColor:"#e65a72",downColor:"#4b79d8",borderUpColor:"#e65a72",borderDownColor:"#4b79d8",wickUpColor:"#e65a72",wickDownColor:"#4b79d8"});
  const hist=ch.addSeries(HistogramSeries,{priceScaleId:"volume",priceFormat:{type:"volume"},priceLineVisible:false,lastValueVisible:false});ch.priceScale("volume").applyOptions({scaleMargins:{top:.83,bottom:0}});
  chart.current=ch;series.current=candles;volume.current=hist;last.current=null;
  let cancelled=false,busy=false,initialized=false,loadedContract:string|null=null;
  const load=async()=>{
   if(cancelled||busy||document.visibilityState==="hidden")return;busy=true;
   try{
    const endpoint=symbol==="NQ"?"/api/futures/nasdaq/candles?interval="+interval:"/api/crypto/candles?symbol="+encodeURIComponent(symbol)+"&interval="+interval;
    const response=await fetch(endpoint+(initialized?"&latest=1":""),{cache:"no-store",signal:AbortSignal.timeout(initialized?12000:28000)});
    if(!response.ok)throw Error("CANDLE_HTTP_"+response.status);
    const j=await response.json();if(symbol==="NQ"&&j.contract&&loadedContract&&j.contract!==loadedContract)initialized=false;if(symbol==="NQ"&&j.contract)loadedContract=String(j.contract);const raw=(j.candles||[]) as Candle[];
    const values=raw.filter(b=>Number.isFinite(b.time)&&Number.isFinite(b.open)&&b.open>0&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)).sort((a,b)=>a.time-b.time);
    if(!values.length)throw Error("NO_HISTORY");if(symbol==="NQ")setNasdaqStatus("");
    if(!initialized){
     candles.setData(values.map(b=>({time:b.time as UTCTimestamp,open:b.open,high:b.high,low:b.low,close:b.close})));
     hist.setData(values.map(b=>({time:b.time as UTCTimestamp,value:b.volume,color:b.close>=b.open?"#efb4be":"#b5c8ee"})));
     ch.timeScale().setVisibleLogicalRange({from:Math.max(0,values.length-110),to:values.length+4});initialized=true;
    }else{
     const previous=last.current;const newest=values[values.length-1];
     const periodSeconds=interval==="1m"?60:interval==="3m"?180:interval==="5m"?300:interval==="15m"?900:interval==="1h"?3600:interval==="4h"?14400:86400;
     if(previous&&newest.time-previous.time>periodSeconds*3){initialized=false;return}
     if(!previous||newest.time>=previous.time){
      candles.update({time:newest.time as UTCTimestamp,open:newest.open,high:newest.high,low:newest.low,close:newest.close});
      hist.update({time:newest.time as UTCTimestamp,value:newest.volume,color:newest.close>=newest.open?"#efb4be":"#b5c8ee"});
     }
    }
    last.current=values[values.length-1];
   }catch{if(symbol==="NQ"&&!initialized&&!cancelled)setNasdaqStatus("나스닥 차트 데이터를 확인하고 있습니다."); /* Preserve last good candles. */ }finally{busy=false}
  };
  void load();const timer=setInterval(()=>void load(),10000);const resume=()=>{if(document.visibilityState==="visible")void load()};document.addEventListener("visibilitychange",resume);
  const resize=new ResizeObserver(()=>ch.applyOptions({width:Math.max(200,el.clientWidth),height:Math.max(310,el.clientHeight)}));resize.observe(el);
  return()=>{cancelled=true;clearInterval(timer);document.removeEventListener("visibilitychange",resume);resize.disconnect();ch.remove();chart.current=null;series.current=null;volume.current=null};
 },[symbol,interval]);
 return <div className="cfdHistoricalChart">
  <div className="cfdChartControls" role="group" aria-label="차트 봉 간격">{timeframes.map(([id,label])=><button type="button" key={id} className={interval===id?"selected":""} onClick={()=>setIntervalValue(id)}>{label}</button>)}</div>
  <div ref={holder} className="cfdCandleCanvas" style={{height:400,width:"100%",minWidth:0}}/>{symbol==="NQ"&&nasdaqStatus&&<p className="cfdNasdaqChartPending">{nasdaqStatus}</p>}
 </div>;
}
