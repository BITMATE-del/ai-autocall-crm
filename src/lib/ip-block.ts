import {Pool} from "pg";
import {normalizedIp} from "@/lib/request-ip";
// Dedicated small read pool and a short-lived cache: a failed IP lookup must never
// block settlement, pricing, wallet access or other unrelated services.
let pool:Pool|undefined;
const cache=new Map<string,{blocked:boolean,expires:number}>();
export async function isBlockedIp(ip:string):Promise<boolean>{
 const normalized=normalizedIp(ip);
 if(!normalized)return false;
 const now=Date.now(),cached=cache.get(normalized);
 if(cached&&cached.expires>now)return cached.blocked;
 const url=process.env.DATABASE_URL||process.env.database_DATABASE_URL;
 if(!url)return false;
 try{
  if(!pool)pool=new Pool({connectionString:url,max:2,connectionTimeoutMillis:1200,query_timeout:1600,statement_timeout:1500,idleTimeoutMillis:15000});
  const result=await pool.query("SELECT 1 FROM km_ip_blocks WHERE ip=$1 AND active=TRUE LIMIT 1",[normalized]);
  const blocked=Boolean(result.rowCount);
  cache.set(normalized,{blocked,expires:now+4000});
  if(cache.size>800)for(const [key,v] of cache)if(v.expires<now)cache.delete(key);
  return blocked;
 }catch(e){
  // Fail open rather than impacting trading or other customers during DB outages.
  if((e as {code?:string}).code!=="42P01")console.warn("IP_ACCESS_CHECK_UNAVAILABLE",String((e as Error).message||"ERROR").slice(0,75));
  return false;
 }
}
