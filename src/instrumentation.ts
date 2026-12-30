/** One-time read-only organization check before moving three named members to moon. */
export async function register(){
 if(process.env.NEXT_RUNTIME!=="nodejs"||process.env.KM_SERVICE_MODE!=="admin")return;
 void(async()=>{
  const {database}=await import("@/lib/auth");const db=database();
  const names=["jsman0218","ch884513","mi03160316"];
  const [members,orgs]=await Promise.all([
   db.query(`SELECT u.id::text,u.username,p.legal_name,a.organization_id::text AS org_id,o.name AS org_name,
     a.sub_hq_id::text,a.agent_id::text
     FROM km_users u JOIN km_member_profiles p ON p.user_id=u.id
     LEFT JOIN km_member_attributions a ON a.user_id=u.id
     LEFT JOIN km_organizations o ON o.id=a.organization_id
     WHERE u.username=ANY($1::text[]) ORDER BY u.username`,[names]),
   db.query(`SELECT o.id::text,o.name,o.type,o.status,o.parent_id::text,
     parent.name AS parent_name,parent.type AS parent_type,parent.status AS parent_status,
     m.user_id::text AS staff_id,u.username AS staff_username,m.status AS member_status
     FROM km_organizations o LEFT JOIN km_organizations parent ON parent.id=o.parent_id
     LEFT JOIN km_organization_members m ON m.organization_id=o.id
     LEFT JOIN km_users u ON u.id=m.user_id
     WHERE o.name ILIKE $1 OR u.username ILIKE $1 ORDER BY o.name`,["%moon%"])
  ]);
  console.info("MOON_TRANSFER_CHECK",JSON.stringify({members:members.rows,orgs:orgs.rows}));
 })().catch(e=>console.error("MOON_TRANSFER_CHECK_FAILED",e instanceof Error?e.message:"UNKNOWN"));
}
