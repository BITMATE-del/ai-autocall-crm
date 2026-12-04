"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import "./auth.css";
const banks=["KB국민은행","신한은행","우리은행","하나은행","NH농협은행","IBK기업은행","SC제일은행","카카오뱅크","케이뱅크","토스뱅크","부산은행","대구은행","경남은행","광주은행","전북은행","제주은행","수협은행","우체국","새마을금고","신협"];
export default function AuthPage(){
const [mode,setMode]=useState<"register"|"login">("register");
const [form,setForm]=useState({username:"",password:"",confirm:"",name:"",birth:"",phone:"",referrer:"",bank:"",account:"",holder:""});
const [consent,setConsent]=useState(false),[error,setError]=useState(""),[busy,setBusy]=useState(false);
const change=(name:keyof typeof form,value:string)=>setForm(prev=>({...prev,[name]:value}));useEffect(()=>{const ref=new URLSearchParams(window.location.search).get("ref");if(ref&&/^[a-zA-Z0-9_-]{3,40}$/.test(ref))change("referrer",ref)},[]);
async function submit(e:React.FormEvent){e.preventDefault();setError("");
const username=form.username.trim();
if(!/^[a-zA-Z0-9_]{4,20}$/.test(username)){setError("아이디는 영문·숫자·밑줄(_)만 사용해 4~20자로 입력해 주세요.");return}
if(!form.password){setError("비밀번호를 입력해 주세요.");return}
if(mode==="register"){
 if(form.password.length<10||form.password.length>128){setError("비밀번호는 10~128자로 입력해 주세요.");return}
 if(form.password!==form.confirm){setError("비밀번호가 일치하지 않습니다.");return}
 if(form.name.trim().length<2||form.name.trim().length>50||/[<>]/.test(form.name)){setError("이름을 2~50자로 입력해 주세요.");return}
 if(!/^\\d{8}$/.test(form.birth)){setError("생년월일은 19901001처럼 숫자 8자리로 입력해 주세요.");return}
 const y=Number(form.birth.slice(0,4)),m=Number(form.birth.slice(4,6)),d=Number(form.birth.slice(6));const birthDate=new Date(Date.UTC(y,m-1,d));
 if(y<1900||birthDate.getUTCFullYear()!==y||birthDate.getUTCMonth()!==m-1||birthDate.getUTCDate()!==d||birthDate.getTime()>Date.now()){setError("올바른 생년월일을 입력해 주세요.");return}
 const phone=form.phone.replace(/[-\\s]/g,"");if(!/^01\\d{8,9}$/.test(phone)){setError("전화번호를 01012345678 형식으로 입력해 주세요.");return}
 if(form.referrer.trim().length>40){setError("추천코드는 40자 이내로 입력해 주세요.");return}
 if(!form.bank){setError("은행을 선택해 주세요.");return}
 if(!/^\\d{8,20}$/.test(form.account.replace(/[\\s-]/g,""))){setError("계좌번호를 숫자 8~20자리로 입력해 주세요.");return}
 if(form.holder.trim()!==form.name.trim()){setError("예금주와 신청자 실명이 일치해야 합니다.");return}
 if(!consent){setError("개인정보 수집·이용에 동의해 주세요.");return}
}
setBusy(true);
try{const res=await fetch("/api/auth/"+mode,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...form,username,consent})});const json=await res.json();if(!res.ok){setError(json.error||"요청을 처리할 수 없습니다.");return}window.location.assign("/")}catch{setError("서버 연결을 확인해주세요.")}finally{setBusy(false)}
}
return <div className="authRoot"><header><Link href="/"><img src="/assets/brand/meta5ft-logo.svg" alt="META5FT" className="authBrandLogo"/></Link><Link href="/">거래 화면으로 돌아가기 →</Link></header><main><div className="authPanel"><div className="authEyebrow">META5FT ACCOUNT</div><h1>{mode==="register"?"회원가입":"로그인"}</h1><p>계정 정보를 입력해주세요.</p><div className="authTabs"><button type="button" className={mode==="register"?"active":""} onClick={()=>{setMode("register");setError("")}}>회원가입</button><button type="button" className={mode==="login"?"active":""} onClick={()=>{setMode("login");setError("")}}>로그인</button></div><form onSubmit={submit} noValidate><h2>계정정보</h2><label htmlFor="username">아이디</label><input id="username" autoComplete="username" minLength={4} maxLength={20} required value={form.username} onChange={e=>change("username",e.target.value.trimStart())} placeholder="영문·숫자·밑줄 4~20자"/><label htmlFor="password">비밀번호</label><input id="password" type="password" autoComplete={mode==="register"?"new-password":"current-password"} minLength={mode==="register"?10:undefined} maxLength={128} required value={form.password} onChange={e=>change("password",e.target.value)} placeholder="비밀번호 입력"/>{mode==="register"&&<><label htmlFor="confirm">비밀번호 확인</label><input id="confirm" type="password" autoComplete="new-password" minLength={10} required value={form.confirm} onChange={e=>change("confirm",e.target.value)} placeholder="비밀번호 재입력"/><h2>개인정보</h2><label htmlFor="name">이름 (실명)</label><input id="name" autoComplete="name" required maxLength={50} value={form.name} onChange={e=>change("name",e.target.value)} placeholder="본인 실명"/><label htmlFor="birth">생년월일</label><input id="birth" inputMode="numeric" required maxLength={8} value={form.birth} onChange={e=>change("birth",e.target.value.replace(/\D/g,"").slice(0,8))} placeholder="19901001"/><label htmlFor="phone">전화번호</label><input id="phone" type="tel" autoComplete="tel" required value={form.phone} onChange={e=>change("phone",e.target.value)} placeholder="01012345678"/><label htmlFor="referrer">추천인 (선택)</label><input id="referrer" maxLength={40} value={form.referrer} onChange={e=>change("referrer",e.target.value)} placeholder="추천인 아이디"/><h2>계좌정보</h2><label htmlFor="bank">은행</label><select id="bank" value={form.bank} required onChange={e=>change("bank",e.target.value)}><option value="">은행 선택</option>{banks.map(b=><option key={b} value={b}>{b}</option>)}</select><label htmlFor="account">계좌번호</label><input id="account" inputMode="numeric" required maxLength={24} value={form.account} onChange={e=>change("account",e.target.value.replace(/[^\d-]/g,""))} placeholder="계좌번호 입력"/><label htmlFor="holder">예금주</label><input id="holder" required maxLength={50} value={form.holder} onChange={e=>change("holder",e.target.value)} placeholder="신청자 본인 실명"/><div className="ownerNotice">예금주는 반드시 신청자 본인과 일치해야 합니다. 실제 은행 계좌 명의 확인은 별도 인증 절차가 필요합니다.</div><label className="consentLine"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} required/><span>회원가입 및 계좌정보 등록을 위한 개인정보 수집·이용에 동의합니다. <a href="/privacy" target="_blank" rel="noopener noreferrer">수집 항목과 보관 안내 확인</a> (실제 은행 명의 확인은 별도 진행)</span></label></>}{error&&<div className="authError" role="alert">{error}</div>}<button disabled={busy} className="authSubmit">{busy?"처리 중...":mode==="register"?"회원가입 완료":"로그인"}</button>{mode==="login"&&<p className="recoveryHelp">계정 접근에 문제가 있나요? 현재 온라인 비밀번호 재설정은 준비 중입니다. 확인되지 않은 경로로 신분증·계좌번호·비밀번호를 보내지 마세요.</p>}</form></div></main></div>
}