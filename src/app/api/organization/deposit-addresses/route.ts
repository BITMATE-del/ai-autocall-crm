import {NextResponse} from "next/server";
import {currentUser,database,isAdmin} from "@/lib/auth";
import {ensureBlockchainSchema} from "@/lib/blockchain-schema";
import {actorFor,permitted} from "@/lib/org-access";
export const dynamic="force-dynamic";
const validAddress=(network:string,address:string)=>network==="TRC20"?/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address):network==="ERC20"&&/^0x[0-9a-fA-F]{40}$/.test(address);
const DEFAULT_HQ_ORG="00000000-0000-4000-8000-000000000001";
async function scope(userId:string,organizationId?:string){
 if(await isAdmin(userId)){
  const orgId=organizationId||DEFAULT_HQ_ORG;
  if(!/^[a-f0-9-]{36}$/i.test(orgId))return null;
  const o=await database().query("SELECT id,type FROM km_organizations WHERE id=$1 AND status='ACTIVE'",[orgId]);
  return o.rows[0]||null;
 }
 const a=await actorFor(userId);
 if(!a?.active||a.role==="ADMIN"||!a.org||(!(await permitted(a,"FUNDING_HISTORY"))&&!(await permitted(a,"FUNDING_APPROVE"))))return null;
 const r=await database().query("SELECT id,type FROM km_organizations WHERE id=$1 AND status='ACTIVE'",[a.org]);return r.rows[0]||null;
}
export async function GET(req:Request){const u=await currentUser();if(!u?.id)return NextResponse.json({error:"LOGIN_REQUIRED"},{status:401});try{await ensureBlockchainSchema();const org=await scope(u.id,new URL(req.url).searchParams.get("organizationId")||undefined);if(!org)return NextResponse.json({error:"NO_ORGANIZATION_SCOPE"},{status:403});const admin=await isAdmin(u.id);
 const [pool,members,organizations]=await Promise.all([
  database().query("SELECT p.id,p.network,p.address,p.status,a.member_id,u.username FROM km_org_deposit_addresses p LEFT JOIN km_member_deposit_addresses a ON a.address_id=p.id LEFT JOIN km_users u ON u.id=a.member_id WHERE p.organization_id=$1 ORDER BY p.created_at DESC LIMIT 200",[org.id]),
  database().query("SELECT m.user_id,u.username FROM km_member_attributions m JOIN km_users u ON u.id=m.user_id WHERE m.organization_id=$1 ORDER BY u.username LIMIT 250",[org.id]),
  admin?database().query("SELECT o.id,o.name,o.type,COUNT(a.user_id)::int AS members FROM km_organizations o LEFT JOIN km_member_attributions a ON a.organization_id=o.id WHERE o.status='ACTIVE' GROUP BY o.id,o.name,o.type ORDER BY CASE o.type WHEN 'HQ' THEN 0 WHEN 'SUB_HQ' THEN 1 ELSE 2 END,o.name LIMIT 300"):Promise.resolve({rows:[]})
 ]);
 return NextResponse.json({organizationId:org.id,addresses:pool.rows,members:members.rows,organizations:organizations.rows},{headers:{"Cache-Control":"no-store"}})}catch{return NextResponse.json({error:"ADDRESS_SERVICE_UNAVAILABLE"},{status:503})}}
export async function POST(req:Request){const u=await currentUser();if(!u?.id)return NextResponse.json({error:"LOGIN_REQUIRED"},{status:401});const origin=req.headers.get("origin"),host=(req.headers.get("x-forwarded-host")||req.headers.get("host")||new URL(req.url).host).split(",")[0].trim();if(origin&&new URL(origin).host!==host)return NextResponse.json({error:"INVALID_ORIGIN"},{status:403});let b:any;try{b=await req.json()}catch{return NextResponse.json({error:"INVALID_BODY"},{status:400})}try{await ensureBlockchainSchema();const org=await scope(u.id,b.organizationId);if(!org)return NextResponse.json({error:"NO_ORGANIZATION_SCOPE"},{status:403});
 const c=await database().connect();try{await c.query("BEGIN");
 if(b.action==="REGISTER"){const network=String(b.network||""),address=String(b.address||"").trim();if(!validAddress(network,address))return await rollback(c,"INVALID_ADDRESS",400);const r=await c.query("INSERT INTO km_org_deposit_addresses(organization_id,network,address,created_by) VALUES($1,$2,$3,$4) ON CONFLICT(network,address) DO NOTHING RETURNING id",[org.id,network,address,u.id]);if(!r.rowCount)return await rollback(c,"ADDRESS_ALREADY_REGISTERED",409);await c.query("COMMIT");return NextResponse.json({ok:true,id:r.rows[0].id},{status:201})}
 if(b.action==="ISSUE"){const memberId=String(b.memberId||""),network=String(b.network||"");if(!/^[a-f0-9-]{36}$/i.test(memberId)||!["TRC20","ERC20"].includes(network))return await rollback(c,"INVALID_REQUEST",400);
 const eligible=await c.query("SELECT user_id FROM km_member_attributions WHERE user_id=$1 AND organization_id=$2 FOR UPDATE",[memberId,org.id]);if(!eligible.rowCount)return await rollback(c,"MEMBER_NOT_DIRECTLY_ASSIGNED",403);
 const existing=await c.query("SELECT a.id,p.address FROM km_member_deposit_addresses a JOIN km_org_deposit_addresses p ON p.id=a.address_id WHERE a.member_id=$1 AND a.network=$2 AND a.organization_id=$3",[memberId,network,org.id]);if(existing.rowCount){await c.query("COMMIT");return NextResponse.json({ok:true,id:existing.rows[0].id,address:existing.rows[0].address,alreadyIssued:true})}
 const assignedElsewhere=await c.query("SELECT id FROM km_member_deposit_addresses WHERE member_id=$1 AND network=$2",[memberId,network]);if(assignedElsewhere.rowCount)return await rollback(c,"ALREADY_ISSUED",409);
 const available=await c.query(`SELECT p.id,p.address FROM km_org_deposit_addresses p WHERE p.organization_id=$1 AND p.network=$2 AND p.status='ACTIVE' AND NOT EXISTS(SELECT 1 FROM km_member_deposit_addresses a WHERE a.address_id=p.id) ORDER BY p.created_at FOR UPDATE OF p SKIP LOCKED LIMIT 1`,[org.id,network]);if(!available.rowCount)return await rollback(c,"NO_AVAILABLE_ADDRESS_IN_OWN_ORGANIZATION",409);
 const issued=await c.query("INSERT INTO km_member_deposit_addresses(member_id,organization_id,network,address_id,issued_by) VALUES($1,$2,$3,$4,$5) RETURNING id",[memberId,org.id,network,available.rows[0].id,u.id]);await c.query("COMMIT");return NextResponse.json({ok:true,id:issued.rows[0].id,address:available.rows[0].address},{status:201})}
 return await rollback(c,"INVALID_ACTION",400)
 }catch(e){await c.query("ROLLBACK");return NextResponse.json({error:"ISSUANCE_FAILED"},{status:409})}finally{c.release()}
 }catch{return NextResponse.json({error:"ADDRESS_SERVICE_UNAVAILABLE"},{status:503})}}
async function rollback(c:{query:(sql:string)=>Promise<unknown>},error:string,status:number){await c.query("ROLLBACK");return NextResponse.json({error},{status})}
