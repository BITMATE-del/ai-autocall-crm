/** Temporary read-only verification for a three-member organization reassignment. */
export async function register(){
 if(process.env.NEXT_RUNTIME!=="nodejs"||process.env.KM_SERVICE_MODE!=="admin")return;
 void (async()=>{
  const {database}=await import("@/lib/auth");
  const db=database();
  const names=["장수만","김태군","하미순"];
  const members=await db.query(`
   SELECT u.id::text AS id,u.username,p.legal_name,
          a.organization_id::text AS org_id,o.name AS org_name,
          a.agent_id::text AS agent_id,a.sub_hq_id::text AS subhq_id
   FROM km_users u JOIN km_member_profiles p ON p.user_id=u.id
   LEFT JOIN km_member_attributions a ON a.user_id=u.id
   LEFT JOIN km_organizations o ON o.id=a.organization_id
   WHERE p.legal_name=ANY($1::text[])
   ORDER BY p.legal_name,u.username`,[names]);
  const orgs=await db.query(`
   SELECT o.id::text AS id,o.name,o.type,o.status,
          o.parent_id::text AS parent_id,p.name AS parent_name,
          m.user_id::text AS agent_user_id,u.username AS agent_username
   FROM km_organizations o LEFT JOIN km_organizations p ON p.id=o.parent_id
   LEFT JOIN km_organization_members m ON m.organization_id=o.id AND m.status='ACTIVE'
   LEFT JOIN km_users u ON u.id=m.user_id
   WHERE o.name ILIKE $1 OR o.name ILIKE $2 ORDER BY o.name`,["%미키%","%miki%"]);
  console.info("MIKI_REASSIGN_DIAG",JSON.stringify({members:members.rows,orgs:orgs.rows}));
 })().catch(e=>console.error("MIKI_REASSIGN_DIAG_ERROR",e instanceof Error?e.message:"UNKNOWN"));
}
