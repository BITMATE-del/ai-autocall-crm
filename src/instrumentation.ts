/**
 * One-time, narrowly scoped META5FT member team reassignment.
 * Does not touch wallets, holdings, trades, user profiles, or passwords.
 * Removes obsolete referral attribution when changing organization, just like
 * the existing authorized member-transfer route.
 * This file is removed after the transaction outcome is verified in logs.
 */
export async function register(){
 if(process.env.NEXT_RUNTIME!=="nodejs"||process.env.KM_SERVICE_MODE!=="admin")return;
 void (async()=>{
  const {database}=await import("@/lib/auth");
  const db=database(),client=await db.connect();
  const dest="16081ead-7a06-4867-aa86-faa8c6cf3a52";
  const targets=[
   {id:"ce449af6-bd69-4a24-8403-c6f6a44533c6",username:"jsman0218",name:"장수만",from:"d8049b29-e9f2-4513-9aaa-06d74c0e761b"},
   {id:"9184d0ef-9d16-44c0-9e7e-dbc5f4d25a25",username:"ch884513",name:"김태군",from:"668f2074-bc8f-4d1a-b231-3d6a45d67f9f"},
   {id:"661a03bc-e78d-45ac-a2e9-45a3e8953dec",username:"mi03160316",name:"하미순",from:"668f2074-bc8f-4d1a-b231-3d6a45d67f9f"}
  ];
  const run="MIKI_20261230_3MEMBERS";
  try{
   await client.query("BEGIN");
   await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",[run]);
   const org=(await client.query(`SELECT o.id,o.name,o.type,o.status,o.parent_id,
    COUNT(m.id)::int AS active_staff
    FROM km_organizations o LEFT JOIN km_organization_members m ON m.organization_id=o.id AND m.status='ACTIVE'
    WHERE o.id=$1 GROUP BY o.id`,[dest])).rows[0];
   if(!org||org.name!=="미키"||org.type!=="SUB_HQ"||org.status!=="ACTIVE"||org.parent_id!=="00000000-0000-4000-8000-000000000001"||org.active_staff<1)throw Error("DESTINATION_NOT_VERIFIED");
   const admin=(await client.query(`SELECT u.id FROM km_users u
    JOIN km_admin_roles ar ON ar.user_id=u.id
    WHERE lower(u.username)='admin' AND ar.role='SUPER_ADMIN'
    ORDER BY u.created_at LIMIT 1`)).rows[0];
   if(!admin)throw Error("HQ_AUDIT_ACTOR_NOT_FOUND");
   const ids=targets.map(t=>t.id);
   const members=(await client.query(`SELECT u.id,u.username,p.legal_name,
    a.organization_id,a.agent_id,a.sub_hq_id,a.referral_code_id
    FROM km_users u JOIN km_member_profiles p ON p.user_id=u.id
    JOIN km_member_attributions a ON a.user_id=u.id
    WHERE u.id=ANY($1::uuid[]) ORDER BY u.id FOR UPDATE OF a`,[ids])).rows;
   if(members.length!==3)throw Error("TARGET_COUNT_MISMATCH");
   for(const t of targets){
    const m=members.find(x=>x.id===t.id);
    if(!m||m.username!==t.username||m.legal_name!==t.name)throw Error("TARGET_IDENTITY_MISMATCH_"+t.username);
    if(m.organization_id!==t.from&&m.organization_id!==dest)throw Error("ORGANIZATION_CHANGED_"+t.username);
   }
   const moving=targets.filter(t=>members.find(x=>x.id===t.id)?.organization_id!==dest);
   for(const t of moving){
    const m=members.find(x=>x.id===t.id);
    const r=await client.query(`UPDATE km_member_attributions
      SET organization_id=$2,sub_hq_id=$2,agent_id=NULL,referral_code_id=NULL
      WHERE user_id=$1 AND organization_id=$3 RETURNING user_id`,[t.id,dest,t.from]);
    if(r.rowCount!==1)throw Error("TRANSFER_NOT_APPLIED_"+t.username);
    await client.query(`INSERT INTO km_member_attribution_history(user_id,previous_org,next_org,actor_id,reason)
      VALUES($1,$2,$3,$4,$5)`,[t.id,t.from,dest,admin.id,run+": requested member reassignment"]);
    await client.query(`INSERT INTO km_management_audit_logs(actor_id,target_id,action,before_data,after_data)
      VALUES($1,$2,'MEMBER_TRANSFER',$3::jsonb,$4::jsonb)`,[
      admin.id,t.id,JSON.stringify({organizationId:t.from,agentId:m.agent_id,subHqId:m.sub_hq_id,referralCodeId:m.referral_code_id}),
      JSON.stringify({organizationId:dest,subHqId:dest,agentId:null,referralCodeId:null,reason:run})
    ]);
   }
   await client.query("COMMIT");
   const check=await db.query(`SELECT u.username,p.legal_name,o.name AS organization,
     a.organization_id::text AS organization_id,a.sub_hq_id::text AS sub_hq_id,
     a.agent_id::text AS agent_id
     FROM km_users u JOIN km_member_profiles p ON p.user_id=u.id
     JOIN km_member_attributions a ON a.user_id=u.id
     JOIN km_organizations o ON o.id=a.organization_id
     WHERE u.id=ANY($1::uuid[]) ORDER BY u.username`,[ids]);
   console.info("MIKI_REASSIGN_RESULT",JSON.stringify({ok:check.rows.length===3&&check.rows.every(x=>x.organization_id===dest&&x.sub_hq_id===dest&&x.agent_id===null),moved:moving.length,members:check.rows}));
  }catch(e){
   await client.query("ROLLBACK").catch(()=>{});
   console.error("MIKI_REASSIGN_FAILED",e instanceof Error?e.message:"UNKNOWN");
  }finally{client.release()}
 })().catch(e=>console.error("MIKI_REASSIGN_START_FAILED",e instanceof Error?e.message:"UNKNOWN"));
}
