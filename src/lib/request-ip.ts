import {isIP} from "node:net";
export function normalizedIp(value:string):string|null{
 const candidate=value.trim().toLowerCase();
 if(candidate.length>45)return null;
 const mapped=candidate.startsWith("::ffff:")?candidate.slice(7):candidate;
 return isIP(mapped)>0?mapped:null;
}
/** Use the ingress-provided remote address, never an address submitted by a member form. */
export function requestClientIp(req:Request):string|null{
 const forwarded=req.headers.get("x-forwarded-for");
 return normalizedIp(forwarded?.split(",")[0]||req.headers.get("x-real-ip")||"");
}
