import {database,init} from "@/lib/auth";
import {ensureOrganizationSchema} from "@/lib/ensure-organizations";
let pending:Promise<void>|undefined;
/** Idempotent additive schema bootstrap for the independent HFM database. Never imports existing META5FT data. */
export async function ensureHFMCoreSchema(){
 if(!pending)pending=(async()=>{
  await init();
  await ensureOrganizationSchema();
  const d=database();
  await d.query(`CREATE TABLE IF NOT EXISTS km_krw_wallets(user_id UUID PRIMARY KEY REFERENCES km_users(id),balance BIGINT NOT NULL DEFAULT 0 CHECK(balance>=0),updated_at TIMESTAMPTZ DEFAULT NOW())`);
  await d.query(`CREATE TABLE IF NOT EXISTS km_cfd_orders(id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES km_users(id),request_id UUID NOT NULL,symbol TEXT NOT NULL,direction TEXT NOT NULL,duration_minutes INTEGER NOT NULL,amount_krw BIGINT NOT NULL,entry_price NUMERIC(24,10) NOT NULL,exit_price NUMERIC(24,10),status TEXT NOT NULL DEFAULT 'ACTIVE',result TEXT,payout_krw BIGINT,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),expires_at TIMESTAMPTZ NOT NULL,settled_at TIMESTAMPTZ,UNIQUE(user_id,request_id))`);
  await d.query(`CREATE TABLE IF NOT EXISTS km_krw_ledger(id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES km_users(id),order_id UUID REFERENCES km_cfd_orders(id),kind TEXT NOT NULL,delta_krw BIGINT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(order_id,kind))`);
  await d.query(`CREATE TABLE IF NOT EXISTS km_funding_requests(id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES km_users(id),kind TEXT NOT NULL CHECK(kind IN ('DEPOSIT','WITHDRAW')),amount_krw BIGINT NOT NULL CHECK(amount_krw>0),status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),reviewed_at TIMESTAMPTZ,reviewed_by UUID REFERENCES km_users(id),admin_note TEXT)`);
  await d.query(`CREATE INDEX IF NOT EXISTS km_funding_member_created ON km_funding_requests(user_id,created_at DESC)`);
  await d.query(`CREATE TABLE IF NOT EXISTS km_support_tickets(id UUID PRIMARY KEY,user_id UUID NOT NULL REFERENCES km_users(id),category TEXT NOT NULL DEFAULT 'DEPOSIT_ACCOUNT',message TEXT NOT NULL,reply TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),replied_at TIMESTAMPTZ,read_at TIMESTAMPTZ,answered_by UUID REFERENCES km_users(id))`);
  await d.query(`CREATE TABLE IF NOT EXISTS km_deposit_share_policies(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),organization_id UUID NOT NULL REFERENCES km_organizations(id),sub_hq_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK(sub_hq_rate_bps BETWEEN 0 AND 10000),min_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK(min_rate_bps BETWEEN 0 AND 10000),max_rate_bps INTEGER NOT NULL DEFAULT 10000 CHECK(max_rate_bps BETWEEN 0 AND 10000),allow_agent_override BOOLEAN NOT NULL DEFAULT FALSE,effective_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),created_by UUID REFERENCES km_users(id),reason TEXT NOT NULL DEFAULT '',created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await d.query(`CREATE INDEX IF NOT EXISTS km_dsp_org_effective ON km_deposit_share_policies(organization_id,effective_at DESC)`);
  await d.query(`CREATE TABLE IF NOT EXISTS km_deposit_share_records(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),source_kind TEXT NOT NULL,source_id TEXT NOT NULL,member_id UUID NOT NULL REFERENCES km_users(id),agent_id UUID NOT NULL REFERENCES km_users(id),agent_org_id UUID NOT NULL REFERENCES km_organizations(id),sub_hq_id UUID NOT NULL REFERENCES km_organizations(id),deposit_amount_krw BIGINT NOT NULL,original_asset TEXT NOT NULL,original_amount NUMERIC(30,12) NOT NULL,exchange_rate NUMERIC(30,12) NOT NULL,sub_hq_rate_bps INTEGER NOT NULL,agent_rate_bps INTEGER NOT NULL,sub_hq_base_krw BIGINT NOT NULL,agent_base_krw BIGINT NOT NULL,confirmed_at TIMESTAMPTZ NOT NULL,calculation_status TEXT NOT NULL DEFAULT 'CALCULATED' CHECK(calculation_status IN ('CALCULATED','REVERSED')),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(source_kind,source_id))`);
  await d.query(`CREATE INDEX IF NOT EXISTS km_dsr_agent_time ON km_deposit_share_records(agent_org_id,confirmed_at DESC)`);
  await d.query(`CREATE INDEX IF NOT EXISTS km_dsr_sub_time ON km_deposit_share_records(sub_hq_id,confirmed_at DESC)`);
  await d.query(`CREATE INDEX IF NOT EXISTS km_dsr_source_member ON km_deposit_share_records(source_kind,source_id,member_id)`);
  await d.query(`CREATE TABLE IF NOT EXISTS km_deposit_share_adjustments(id UUID PRIMARY KEY DEFAULT gen_random_uuid(),record_id UUID NOT NULL REFERENCES km_deposit_share_records(id),reason TEXT NOT NULL,actor_id UUID NOT NULL REFERENCES km_users(id),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),kind TEXT NOT NULL)`);
  await d.query(`CREATE UNIQUE INDEX IF NOT EXISTS km_deposit_share_one_reversal ON km_deposit_share_adjustments(record_id) WHERE kind='REVERSAL'`);
 })().catch(e=>{pending=undefined;throw e});
 return pending;
}
