import {NextResponse} from "next/server";
import {database} from "@/lib/auth";
import {ensureUnlisted} from "@/lib/unlisted-management";
export const dynamic="force-dynamic";
const asInt=(v:string|null,def:number,max:number)=>{const n=Number(v);return Number.isSafeInteger(n)&&n>0?Math.min(n,max):def};
export async function GET(req:Request){
 try{
  await ensureUnlisted();
  const p=new URL(req.url).searchParams;
  const q=String(p.get("q")||"").trim().slice(0,80);
  const type=String(p.get("type")||"").trim();
  if(type&&!["UNLISTED","IPO","PRE_IPO"].includes(type))return NextResponse.json({error:"INVALID_TYPE"},{status:400});
  const page=asInt(p.get("page"),1,1000),limit=asInt(p.get("limit"),20,60),db=database();
  const filter="visibility='PUBLISHED' AND ($1='' OR name ILIKE '%'||$1||'%' OR code ILIKE '%'||$1||'%' OR catalog_english_name ILIKE '%'||$1||'%') AND ($2='' OR type=$2)";
  const [total,rows]=await Promise.all([
   db.query("SELECT COUNT(*)::int count FROM hfm_unlisted_securities WHERE "+filter,[q,type]),
   db.query("SELECT id,code,name,type,stage,catalog_category AS category,catalog_english_name AS english_name,catalog_asof AS source_asof,logo_data AS logo_url,offer_min,offer_max,starts_on,ends_on FROM hfm_unlisted_securities WHERE "+filter+" ORDER BY name ASC,code ASC LIMIT $3 OFFSET $4",[q,type,limit,(page-1)*limit])
  ]);
  return NextResponse.json({count:total.rows[0]?.count||0,page,limit,items:rows.rows},{headers:{"Cache-Control":"public, max-age=30, stale-while-revalidate=60"}});
 }catch(e){console.error("HFM_UNLISTED_CATALOG_FAILED",e instanceof Error?e.message:String(e));return NextResponse.json({error:"CATALOG_UNAVAILABLE"},{status:503})}
}
