import {requestClientIp} from "@/lib/request-ip";
import {NextRequest,NextResponse} from "next/server";
import {register,throttle} from "@/lib/auth";
import {enqueueAlert} from "@/lib/telegram-alerts";
import {randomUUID} from "node:crypto";
const fail=(error:string,status=400)=>NextResponse.json({error},{status});
const banks=new Set(["국민은행","신한은행","우리은행","하나은행","농협은행","기업은행","카카오뱅크","케이뱅크","토스뱅크","SC제일은행","부산은행","대구은행","경남은행","광주은행","전북은행","제주은행","수협은행","새마을금고","신협","우체국","저축은행","기타"]);
export async function POST(req:NextRequest){try{
const origin=req.headers.get("origin");if(origin&&new URL(origin).host!==(req.headers.get("x-forwarded-host")||req.headers.get("host")||req.nextUrl.host).split(",")[0].trim())return fail("잘못된 요청입니다.",403);
const b=await req.json();
const username=String(b.username||"").trim(),password=String(b.password||""),confirm=String(b.confirm||""),legalName=String(b.name||"").trim(),birth=String(b.birth||"").trim(),phone=String(b.phone||"").replace(/[-\s]/g,""),referral=String(b.referrer||"").trim(),bank=String(b.bank||"").trim(),account=String(b.account||"").replace(/[\s-]/g,"");
if(username.toLowerCase()==="admin")return fail("사용할 수 없는 아이디입니다.");
if(!/^[a-zA-Z0-9_]{4,20}$/.test(username))return fail("아이디는 영문, 숫자, 밑줄 4~20자로 입력하세요.");
if(password.length<6||password.length>128||password!==confirm)return fail("비밀번호는 6자 이상이어야 하며 확인값과 일치해야 합니다.");
if(legalName.length<2||legalName.length>50||/[<>]/.test(legalName))return fail("실명을 확인해주세요.");
if(!/^\d{8}$/.test(birth))return fail("생년월일을 8자리로 입력하세요.");
const year=Number(birth.slice(0,4)),month=Number(birth.slice(4,6)),day=Number(birth.slice(6));const parsed=new Date(Date.UTC(year,month-1,day));
if(year<1900||parsed.getUTCFullYear()!==year||parsed.getUTCMonth()!==month-1||parsed.getUTCDate()!==day||parsed.getTime()>Date.now())return fail("유효한 생년월일을 입력하세요.");
if(!/^01\d{8,9}$/.test(phone))return fail("전화번호를 확인해주세요.");
if(!referral)return fail("회원가입에는 추천코드가 반드시 필요합니다.");
if(referral.length<2||referral.length>40)return fail("추천코드는 2~40자로 입력해주세요.");
if(!banks.has(bank))return fail("은행을 선택해 주세요.");
if(!/^\d{6,20}$/.test(account))return fail("계좌번호는 숫자 6~20자리로 입력하세요.");
if(b.consent!==true)return fail("개인정보 수집 및 이용에 동의해주세요.");
const clientIp=requestClientIp(req);
// A shared proxy IP must not cause all visitors to be blocked. Validate before consuming a quota.
const userLimit=await throttle("signup-account-v2",username.toLowerCase(),8,600);
if(!userLimit.allowed)return NextResponse.json({error:"해당 아이디의 가입 시도가 많습니다. 잠시 후 다시 시도해 주세요.",retryAfter:userLimit.retryAfter},{status:429,headers:{"Retry-After":String(userLimit.retryAfter)}});
if(clientIp){
 const ipLimit=await throttle("signup-ip-v2",clientIp,30,600);
 if(!ipLimit.allowed)return NextResponse.json({error:"가입 요청이 일시적으로 많습니다. 잠시 후 다시 시도해 주세요.",retryAfter:ipLimit.retryAfter},{status:429,headers:{"Retry-After":String(ipLimit.retryAfter)}});
}

const u=await register({signupIp:clientIp,username,password,legalName,birthDate:birth.slice(0,4)+"-"+birth.slice(4,6)+"-"+birth.slice(6),phone,referral,bank,account});
await enqueueAlert(randomUUID(),u.id,"신규 회원가입","가입 아이디: "+u.username+"\n성명: "+legalName+"\n은행: "+bank+"\n추천코드: "+(referral||"없음")).catch(e=>console.error("SIGNUP_ALERT_QUEUE_FAILED",e instanceof Error?e.message:"UNKNOWN"));
return NextResponse.json({status:"PENDING",message:"가입 신청이 접수되었습니다. 관리자 승인 후 로그인할 수 있습니다.",username:u.username},{status:201})
}catch(e){const code=(e as {code?:string}).code;if(code==="23505")return fail("이미 사용 중인 아이디입니다.",409);if(code==="INVALID_REFERRAL")return fail("추천코드가 유효하지 않거나 사용이 중지되었습니다.",400);console.error("META5FT_SIGNUP_FAILED",{code:code||"UNKNOWN",message:e instanceof Error?e.message:String(e)});return fail("가입 처리 중 문제가 발생했습니다.",500)}}
