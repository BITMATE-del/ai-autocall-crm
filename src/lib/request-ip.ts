import {isIP} from "node:net";
/** Capture the remote address supplied by the trusted Railway ingress, never by the signup form. */
export function requestClientIp(req:Request):string|null{
 const forwarded=req.headers.get("x-forwarded-for");
 const candidate=(forwarded?.split(",")[0]||req.headers.get("x-real-ip")||"").trim();
 return candidate.length<=45&&isIP(candidate)>0?candidate:null;
}
