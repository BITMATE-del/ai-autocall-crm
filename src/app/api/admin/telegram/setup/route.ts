import {NextRequest,NextResponse} from "next/server";
import {request as httpsRequest} from "node:https";
import {currentUser,isAdmin} from "@/lib/auth";
export const dynamic="force-dynamic";

const expectedWebhookUrl=()=> "https://admin.hfm-cfd.co.kr/api/telegram/webhook";

type TelegramResult={ok:boolean;result?:Record<string,unknown>;description?:string;error_code?:number};
async function telegramCall(method:"setWebhook"|"getWebhookInfo"|"getMe",token:string,payload?:Record<string,unknown>):Promise<TelegramResult>{
 // Railway outbound connectivity can be inconsistent when the runtime resolves Telegram's IPv6 addresses.
 // Prefer an explicit IPv4 TLS connection, while preserving TLS hostname verification.
 return await new Promise<TelegramResult>((resolve,reject)=>{
  const body=payload?JSON.stringify(payload):"";
  const req=httpsRequest({
   hostname:"api.telegram.org",port:443,method:payload?"POST":"GET",path:"/bot"+token+"/"+method,
   family:4,timeout:9000,headers:payload?{"Content-Type":"application/json","Content-Length":Buffer.byteLength(body)}:{Accept:"application/json"}
  },response=>{
   let text="";
   response.setEncoding("utf8");
   response.on("data",(chunk:string)=>{text+=chunk;if(text.length>300000)req.destroy(new Error("RESPONSE_TOO_LARGE"))});
   response.on("end",()=>{
    try{const data=JSON.parse(text) as TelegramResult;if(!data||typeof data.ok!=="boolean")throw Error("INVALID_TELEGRAM_JSON");resolve(data)}
    catch{reject(new Error("TELEGRAM_INVALID_RESPONSE"))}
   });
  });
  req.on("timeout",()=>req.destroy(Object.assign(new Error("TELEGRAM_TIMEOUT"),{code:"ETIMEDOUT"})));
  req.on("error",reject);
  if(body)req.write(body);
  req.end();
 });
}
function failure(e:unknown){
 const code=String((e as {code?:string})?.code||"");
 const message=String((e as Error)?.message||"");
 console.error("HFM_TELEGRAM_CONNECT_ERROR",{code:code.slice(0,50),message:message.slice(0,120).replace(/\d{5,}:[A-Za-z0-9_-]+/g,"[redacted]")});
 const reason=code==="ETIMEDOUT"?"Telegram 서버 연결 시간 초과":code==="ENETUNREACH"||code==="EHOSTUNREACH"?"Telegram 서버 네트워크 연결 불가":code==="ECONNRESET"?"Telegram 서버 연결이 중단됨":"Telegram API 요청 실패";
 return NextResponse.json({error:"TELEGRAM_UNREACHABLE",message:reason+" (Railway 관리자 서버). 연결을 다시 확인해 주세요.",networkCode:code||"REQUEST_FAILED"},{status:503});
}
export async function POST(req:NextRequest){
 const u=await currentUser();if(!u?.id||!(await isAdmin(u.id)))return NextResponse.json({error:"FORBIDDEN"},{status:403});
 const origin=req.headers.get("origin");
 const host=(req.headers.get("x-forwarded-host")||req.headers.get("host")||req.nextUrl.host).split(",")[0].trim();
 if(!origin||new URL(origin).host!==host)return NextResponse.json({error:"INVALID_ORIGIN"},{status:403});
 const token=process.env.HFM_TELEGRAM_BOT_TOKEN?.trim();
 const secret=process.env.HFM_TELEGRAM_WEBHOOK_SECRET?.trim();
 if(!token)return NextResponse.json({error:"BOT_TOKEN_MISSING",message:"Railway jay-sol-admin Variables에 HFM_TELEGRAM_BOT_TOKEN을 설정해 주세요."},{status:503});
 if(!secret)return NextResponse.json({error:"WEBHOOK_SECRET_MISSING",message:"Railway jay-sol-admin Variables에 HFM_TELEGRAM_WEBHOOK_SECRET을 설정해 주세요."},{status:503});
 if(!/^[A-Za-z0-9_-]{16,256}$/.test(secret))return NextResponse.json({error:"INVALID_WEBHOOK_SECRET_FORMAT",message:"웹훅 인증키는 16~256자의 영문·숫자·밑줄·하이픈으로 설정해 주세요."},{status:503});
 if(!/^\d+:[a-zA-Z0-9_-]{20,}$/.test(token))return NextResponse.json({error:"INVALID_BOT_TOKEN_FORMAT",message:"BotFather에서 발급받은 봇 토큰 형식을 확인해 주세요."},{status:503});
 try{
  const me=await telegramCall("getMe",token);
  if(!me.ok||String(me.result?.username||"").toLowerCase()!=="tolsol2302491_bot")return NextResponse.json({error:"BOT_USERNAME_MISMATCH",message:"등록한 봇 토큰이 @tolsol2302491_bot의 토큰이 아닙니다."},{status:409});
  const target=expectedWebhookUrl();
  const result=await telegramCall("setWebhook",token,{url:target,secret_token:secret,drop_pending_updates:false});
  if(!result.ok)return NextResponse.json({error:"TELEGRAM_SETUP_FAILED",message:"Telegram 웹훅 등록 거절: "+String(result.description||"응답 확인 필요").slice(0,180),telegramCode:result.error_code||null},{status:502});
  const info=await telegramCall("getWebhookInfo",token);
  if(!info.ok||info.result?.url!==target)return NextResponse.json({error:"WEBHOOK_VERIFY_FAILED",message:"등록 요청 후 Telegram 웹훅 주소가 일치하지 않습니다."},{status:502});
  return NextResponse.json({ok:true,expectedUrl:target,configuredUrl:target,pendingUpdates:info.result?.pending_update_count??null});
 }catch(e){return failure(e)}
}
export async function GET(){
 const u=await currentUser();if(!u?.id||!(await isAdmin(u.id)))return NextResponse.json({error:"FORBIDDEN"},{status:403});
 const token=process.env.HFM_TELEGRAM_BOT_TOKEN?.trim();
 if(!token)return NextResponse.json({error:"BOT_TOKEN_MISSING"},{status:503});
 try{
  const r=await telegramCall("getWebhookInfo",token);
  if(!r.ok)return NextResponse.json({error:"WEBHOOK_STATUS_FAILED",message:String(r.description||"조회 실패").slice(0,150)},{status:502});
  const info=r.result||{};
  return NextResponse.json({ok:true,configuredUrl:String(info.url||"")||null,expectedUrl:expectedWebhookUrl(),pendingUpdates:info.pending_update_count??null,lastErrorDate:info.last_error_date?new Date(Number(info.last_error_date)*1000).toISOString():null,lastErrorMessage:String(info.last_error_message||"").slice(0,300)||null,maxConnections:info.max_connections??null},{headers:{"Cache-Control":"no-store"}});
 }catch(e){return failure(e)}
}
