'use strict';
const {request}=require('node:https');
const TARGET='https://toli-admin-production.up.railway.app/api/telegram/webhook';
const API_HOST='api.telegram.org';
async function telegramCall(token,method,payload){
 const body=payload?JSON.stringify(payload):'';
 return new Promise((resolve,reject)=>{
  const req=request({hostname:API_HOST,port:443,method:payload?'POST':'GET',path:'/bot'+token+'/'+method,
   family:4,timeout:9500,headers:payload?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}:{Accept:'application/json'}},res=>{
    let text='';res.setEncoding('utf8');
    res.on('data',chunk=>{text+=chunk;if(text.length>200000)req.destroy(new Error('RESPONSE_TOO_LARGE'))});
    res.on('end',()=>{try{const j=JSON.parse(text);resolve(j)}catch{reject(new Error('INVALID_TELEGRAM_RESPONSE'))}});
   });
  req.on('timeout',()=>req.destroy(Object.assign(new Error('TIMEOUT'),{code:'ETIMEDOUT'})));
  req.on('error',reject);
  if(body)req.write(body);req.end();
 });
}
async function run(){
 if(process.env.RAILWAY_PROJECT_ID!=='8c82f879-6a1d-47cd-aeef-d1df666c0bcf'||process.env.KM_SERVICE_MODE!=='admin')return;
 const token=String(process.env.HFM_TELEGRAM_BOT_TOKEN||'').trim();
 const secret=String(process.env.HFM_TELEGRAM_WEBHOOK_SECRET||'').trim();
 if(!/^\d+:[A-Za-z0-9_-]{20,}$/.test(token)||!/^[A-Za-z0-9_-]{16,256}$/.test(secret)){
  console.log('HFM_TG_BOOTSTRAP_SKIPPED','BOT_TOKEN_OR_SECRET_NOT_CONFIGURED');return;
 }
 // This clone must use its own explicitly named bot. Never rebind the original project's bot.
 const expectedUsername=String(process.env.HFM_TELEGRAM_BOT_USERNAME||'').trim().toLowerCase().replace(/^@/,'');
 if(!expectedUsername){console.log('HFM_TG_BOOTSTRAP_SKIPPED','CLONE_BOT_USERNAME_NOT_SET');return;}
 try{
  const self=await telegramCall(token,'getMe');
  const username=String(self.result?.username||'').toLowerCase();
  if(!self.ok||username!==expectedUsername){
   console.error('HFM_TG_BOOTSTRAP_SKIPPED','BOT_USERNAME_MISMATCH',username||'unknown');
   return;
  }
  console.log('HFM_TG_BOT_IDENTITY_VERIFIED',username);
 }catch(e){console.warn('HFM_TG_BOT_IDENTITY_UNVERIFIED',String(e.code||'REQUEST_FAILED').slice(0,60));return}
 for(let attempt=1;attempt<=3;attempt++){
  try{
   const info=await telegramCall(token,'getWebhookInfo');
   if(!info.ok)throw Object.assign(new Error('TELEGRAM_INFO_REJECTED'),{code:'TELEGRAM_API_REJECTED'});
   if(info.result?.url===TARGET){
    console.log('HFM_TG_WEBHOOK_READY',TARGET,'already_active');return;
   }
   const set=await telegramCall(token,'setWebhook',{url:TARGET,secret_token:secret,drop_pending_updates:false});
   if(!set.ok){console.log('HFM_TG_WEBHOOK_REJECTED',String(set.description||'UNKNOWN').slice(0,160));return;}
   const verify=await telegramCall(token,'getWebhookInfo');
   if(verify.ok&&verify.result?.url===TARGET){
    console.log('HFM_TG_WEBHOOK_READY',TARGET,'registered');return;
   }
   throw Object.assign(new Error('WEBHOOK_VERIFY_FAILED'),{code:'VERIFY_FAILED'});
  }catch(e){
   console.warn('HFM_TG_BOOTSTRAP_RETRY',attempt,String(e.code||'REQUEST_FAILED').slice(0,60));
   if(attempt<3)await new Promise(resolve=>setTimeout(resolve,2500*attempt));
  }
 }
 console.error('HFM_TG_WEBHOOK_NOT_READY');
}
module.exports={run};
