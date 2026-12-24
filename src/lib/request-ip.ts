import {isIP} from "node:net";
export function normalizedIp(value:string):string|null{
 const candidate=value.trim().toLowerCase().replace(/^\[([^\]]+)\](?::\d+)?$/,"$1");
 const mapped=candidate.startsWith("::ffff:")?candidate.slice(7):candidate;
 if(mapped.length>45)return null;
 return isIP(mapped)>0?mapped:null;
}
/** Address from trusted reverse-proxy metadata. Never accept an IP from request body or URL. */
export function requestClientIp(req:Request):string|null{
 // Some ingress configurations do not propagate x-forwarded-for to Next routes.
 const headers=["cf-connecting-ip","true-client-ip","x-real-ip","x-client-ip","x-forwarded-for","forwarded"];
 for(const name of headers){
  const raw=req.headers.get(name);
  if(!raw)continue;
  if(name==="forwarded"){
   const match=raw.match(/(?:^|[;,])\s*for=(?:"?\[?)([0-9a-f:.]+)(?:\]?"?)/i);
   if(match){const ip=normalizedIp(match[1]);if(ip)return ip}
  }else{
   const ip=normalizedIp(raw.split(",")[0]);if(ip)return ip;
  }
 }
 return null;
}
