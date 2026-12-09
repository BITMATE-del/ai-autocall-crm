/** Verified public Binance spot historical close nearest to CFD expiry.
 * 1-second candlesticks avoid dependence on 1-minute bar boundaries and
 * the oldest-first aggTrades pagination on high-volume instruments.
 * Never use a post-expiry candle, live ticker, or fabricated price.
 */
const symbols=new Set(["BTCUSDT","ETHUSDT","SOLUSDT","XRPUSDT","BNBUSDT","DOGEUSDT"]);
export async function cryptoSettlement(symbol:string,expiry:number,duration:number){
 if(!symbols.has(symbol))throw Error("UNSUPPORTED_SYMBOL");
 if(!Number.isFinite(expiry)||expiry>Date.now()-5000)throw Error("CANDLE_PENDING");
 const url=new URL("https://data-api.binance.vision/api/v3/klines");
 url.searchParams.set("symbol",symbol);
 url.searchParams.set("interval","1s");
 url.searchParams.set("startTime",String(Math.floor((expiry-16000)/1000)*1000));
 url.searchParams.set("endTime",String(expiry));
 url.searchParams.set("limit","30");
 let response:Response;
 try{response=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(6500)});}
 catch{throw Error("SECOND_CANDLE_PROVIDER_UNAVAILABLE")}
 if(!response.ok)throw Error("SECOND_CANDLE_HTTP_"+response.status);
 const json:unknown=await response.json().catch(()=>null);
 if(!Array.isArray(json))throw Error("SECOND_CANDLE_INVALID");
 const bars=json.filter((v):v is unknown[]=>Array.isArray(v)&&v.length>=7&&
   Number.isFinite(Number(v[6]))&&Number(v[6])<=expiry&&Number(v[6])<=Date.now()&&
   Number(v[6])>=expiry-10000&&Number.isFinite(Number(v[4]))&&Number(v[4])>0)
  .sort((a,b)=>Number(b[6])-Number(a[6]));
 const bar=bars[0];
 if(!bar){
  // Once a historical 1-second series is missing, do not silently reuse an
  // older 1-minute bar for a 30-second order.
  if(duration===30)throw Error("SETTLEMENT_SECOND_CANDLE_PENDING");
  throw Error("SETTLEMENT_SECOND_CANDLE_PENDING");
 }
 return {exit:Number(bar[4]),source:"BINANCE_1SEC_EXPIRY_CANDLE"};
}
