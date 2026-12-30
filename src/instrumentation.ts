/** One-time, auditable, idempotent assignment to moon (agent of Miki sub-HQ). */
export async function register(){
 if(process.env.NEXT_RUNTIME!=="nodejs"||process.env.KM_SERVICE_MODE!=="admin")return;
 void(async()=>{
  const {database}=await import("@/lib/auth");const db=database();const c=await db.connect();
  const org="fee0314c-da52-45d2-8f5b-45079d2a5495";
  const subhq="16081ead-7a06-4867-aa86-faa8c6cf3a52";
  const staff="e72a1b98-312f-4758-8733-9d6947e7282a";
  const targets=[
   {id:"ce449af6-bd69-4a24-8403-c6f6a44533c6",username:"jsman0218",name:"장수만"},
   {id:"9184d0ef-9d16-44c0-9e7e-dbc5f4d25a25",username:"ch884513",name:"김태군"},
   {id:"661a03bc-e78d-45ac-a2e9-45a3e8953dec",username:"mi03160316",name:"하미순"}
  ];
  try{
   await c.query("BEGIN");
   await c.query("SELECT pg_advisory_xact_lock(hashtext($1))",["MOON_20261230_MEMBER_ASSIGNMENT"]);
   const dest=(await c.query(`SELECT o.id,o.name,o.type,o.status,o.parent_id,p.name AS parent_name,p.type AS parent_type,p.status AS parent_status,
     m.user_id,m.status AS staff_status,u.username AS staff_username
     FROM km_organizations o JOIN km_organizations p ON p.id=o.parent_id
     JOIN km_organization_members m ON m.organization_id=o.id JOIN km_users u ON u.id=m.user_id
     WHERE o.id=$1 AND m.user_id=$2 FOR SHARE OF o,p,m,u`,[org,staff])).rows[0];
   if(!dest||dest.name!=="문주호"||dest.type!=="AGENT"||dest.status!=="ACTIVE"||dest.parent_id!==subhq||
      dest.parent_name!=="미키"||dest.parent_type!=="SUB_HQ"||dest.parent_status!=="ACTIVE"||
      dest.staff_status!=="ACTIVE"||dest.staff_username!=="moon")throw Error("MOON_DESTINATION_NOT_VERIFIED");
   const actor=(await c.query(`SELECT u.id FROM km_users u JOIN km_admin_roles r ON r.user_id=u.id
      WHERE lower(u.username)='admin' AND r.role='SUPER_ADMIN' LIMIT 1`)).rows[0];
   if(!actor)throw Error("HQ_AUDIT_ACTOR_NOT_FOUND");
   const members=(await c.query(`SELECT u.id,u.username,p.legal_name,a.organization_id,a.sub_hq_id,a.agent_id,a.referral_code_id
     FROM km_users u JOIN km_member_profiles p ON p.user_id=u.id
     JOIN km_member_attributions a ON a.user_id=u.id
     WHERE u.id=ANY($1::uuid[]) FOR UPDATE OF a`,[targets.map(x=>x.id)])).rows;
   if(members.length!==3)throw Error("MEMBER_COUNT_MISMATCH");
   let changed=0;
   for(const t of targets){
    const m=members.find(x=>x.id===t.id);
    if(!m||m.username!==t.username||m.legal_name!==t.name)throw Error("MEMBER_IDENTITY_MISMATCH_"+t.username);
    if(![org,subhq].includes(m.organization_id)||m.sub_hq_id!==subhq)throw Error("MEMBER_ORGANIZATION_CHANGED_"+t.username);
    if(m.organization_id===org&&m.agent_id===staff)continue;
    if(m.organization_id!==subhq||m.agent_id!==null)throw Error("MEMBER_ASSIGNMENT_CONFLICT_"+t.username);
    const updated=await c.query(`UPDATE km_member_attributions SET organization_id=$2,agent_id=$3,sub_hq_id=$4,referral_code_id=NULL
       WHERE user_id=$1 AND organization_id=$4 AND agent_id IS NULL
       RETURNING user_id`,[t.id,org,staff,subhq]);
    if(updated.rowCount!==1)throw Error("UPDATE_CONFLICT_"+t.username);
    await c.query(`INSERT INTO km_member_attribution_history(user_id,previous_org,next_org,actor_id,reason)
     VALUES($1,$2,$3,$4,$5)`,[t.id,subhq,org,actor.id,"MOON_20261230: assign member under moon agent of Miki"]);
    await c.query(`INSERT INTO km_management_audit_logs(actor_id,target_id,action,before_data,after_data)
      VALUES($1,$2,'MEMBER_TRANSFER',$3::jsonb,$4::jsonb)`,[
       actor.id,t.id,JSON.stringify({organizationId:subhq,subHqId:subhq,agentId:null}),
       JSON.stringify({organizationId:org,subHqId:subhq,agentId:staff,username:"moon",reason:"MOON_20261230"})
    ]);
    changed++;
   }
   await c.query("COMMIT");
   const result=await db.query(`SELECT u.username,p.legal_name,o.name AS organization,a.organization_id::text,a.sub_hq_id::text,a.agent_id::text,
    manager.username AS agent_username
    FROM km_users u JOIN km_member_profiles p ON p.user_id=u.id JOIN km_member_attributions a ON a.user_id=u.id
    JOIN km_organizations o ON o.id=a.organization_id LEFT JOIN km_users manager ON manager.id=a.agent_id
    WHERE u.id=ANY($1::uuid[]) ORDER BY u.username`,[targets.map(x=>x.id)]);
   const ok=result.rows.length===3&&result.rows.every(x=>x.organization_id===org&&x.sub_hq_id===subhq&&x.agent_id===staff&&x.agent_username==="moon");
   console.info("MOON_ASSIGNMENT_RESULT",JSON.stringify({ok,changed,members:result.rows}));
  }catch(e){await c.query("ROLLBACK").catch(()=>{});console.error("MOON_ASSIGNMENT_ERROR",e instanceof Error?e.message:"UNKNOWN")}
  finally{c.release()}
 })().catch(e=>console.error("MOON_ASSIGNMENT_START_FAILED",e instanceof Error?e.message:"UNKNOWN"));
}
