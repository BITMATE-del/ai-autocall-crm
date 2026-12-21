import {database,init} from "@/lib/auth";
let pending:Promise<void>|undefined;
export function ensureUnlisted(){return pending??(pending=(async()=>{
 await init();const d=database();
 await d.query(`CREATE TABLE IF NOT EXISTS hfm_unlisted_securities(
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),code TEXT NOT NULL UNIQUE,name TEXT NOT NULL,type TEXT NOT NULL CHECK(type IN ('UNLISTED','IPO','PRE_IPO')),
 stage TEXT NOT NULL DEFAULT 'PREPARING',visibility TEXT NOT NULL DEFAULT 'DRAFT',offer_min NUMERIC(20,2) NOT NULL DEFAULT 0,offer_max NUMERIC(20,2) NOT NULL DEFAULT 0,
 reference_buy NUMERIC(20,2) NOT NULL DEFAULT 0,reference_sell NUMERIC(20,2) NOT NULL DEFAULT 0,
 starts_on DATE,ends_on DATE,underwriter TEXT NOT NULL DEFAULT '',description TEXT NOT NULL DEFAULT '',
 logo_data TEXT,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
 await d.query(`CREATE TABLE IF NOT EXISTS hfm_unlisted_positions(
 member_id UUID NOT NULL REFERENCES km_users(id),security_id UUID NOT NULL REFERENCES hfm_unlisted_securities(id),
 qty BIGINT NOT NULL DEFAULT 0 CHECK(qty>=0),reserved BIGINT NOT NULL DEFAULT 0 CHECK(reserved>=0),
 cost NUMERIC(28,2) NOT NULL DEFAULT 0 CHECK(cost>=0),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 PRIMARY KEY(member_id,security_id))`);
 await d.query(`CREATE TABLE IF NOT EXISTS hfm_unlisted_events(
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),member_id UUID NOT NULL REFERENCES km_users(id),security_id UUID NOT NULL REFERENCES hfm_unlisted_securities(id),
 action TEXT NOT NULL,qty BIGINT NOT NULL DEFAULT 0,unit_price NUMERIC(20,2) NOT NULL DEFAULT 0,
 before_state JSONB NOT NULL,after_state JSONB NOT NULL,actor_id UUID NOT NULL REFERENCES km_users(id),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
 await d.query(`CREATE TABLE IF NOT EXISTS hfm_unlisted_transfers(
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),member_id UUID NOT NULL REFERENCES km_users(id),security_id UUID NOT NULL REFERENCES hfm_unlisted_securities(id),
 qty BIGINT NOT NULL CHECK(qty>0),status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),
 broker TEXT NOT NULL DEFAULT '',account_masked TEXT NOT NULL DEFAULT '',
 requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),reviewed_at TIMESTAMPTZ,reviewed_by UUID REFERENCES km_users(id),
 external_confirmed BOOLEAN NOT NULL DEFAULT FALSE,UNIQUE(id))`);
 await d.query(`CREATE TABLE IF NOT EXISTS hfm_unlisted_audit(
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),actor_id UUID NOT NULL REFERENCES km_users(id),
 action TEXT NOT NULL,security_id UUID REFERENCES hfm_unlisted_securities(id),member_id UUID REFERENCES km_users(id),
 detail JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
 for(const field of ["catalog_origin TEXT NOT NULL DEFAULT 'MANUAL'","catalog_category TEXT NOT NULL DEFAULT ''","catalog_english_name TEXT NOT NULL DEFAULT ''","catalog_stock_type TEXT NOT NULL DEFAULT ''","catalog_source_url TEXT","catalog_asof TEXT","catalog_synced_at TIMESTAMPTZ"])await d.query('ALTER TABLE hfm_unlisted_securities ADD COLUMN IF NOT EXISTS '+field);
 await d.query(`CREATE TABLE IF NOT EXISTS hfm_unlisted_inbound_requests(
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 member_id UUID NOT NULL REFERENCES km_users(id),
 security_id UUID NOT NULL REFERENCES hfm_unlisted_securities(id),
 qty BIGINT NOT NULL CHECK(qty>0),
 declared_unit_price NUMERIC(20,2) NOT NULL DEFAULT 0 CHECK(declared_unit_price>=0),
 declaration TEXT NOT NULL,
 evidence_reference TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),
 review_note TEXT,
 external_confirmation TEXT,
 reviewer_id UUID REFERENCES km_users(id),
 requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 reviewed_at TIMESTAMPTZ
 )`);
 await d.query("CREATE INDEX IF NOT EXISTS hfm_unlisted_inbound_member_time ON hfm_unlisted_inbound_requests(member_id,requested_at DESC)");
 await d.query("CREATE INDEX IF NOT EXISTS hfm_unlisted_inbound_status_time ON hfm_unlisted_inbound_requests(status,requested_at DESC)");
 await d.query(`CREATE TABLE IF NOT EXISTS hfm_ipo_sync_status(
 id INTEGER PRIMARY KEY CHECK(id=1),last_attempt_at TIMESTAMPTZ,last_success_at TIMESTAMPTZ,
 last_error TEXT,source_updated_at TEXT,source_count INTEGER NOT NULL DEFAULT 0,
 imported_count INTEGER NOT NULL DEFAULT 0,source_status TEXT NOT NULL DEFAULT 'PENDING'
 )`);
 await d.query("ALTER TABLE hfm_unlisted_securities ADD COLUMN IF NOT EXISTS catalog_listing_date DATE");
 })().catch(e=>{pending=undefined;throw e}));}
export const allowedTypes=['UNLISTED','IPO','PRE_IPO'];
export const allowedStages=['PREPARING','UPCOMING','OFFERING','LISTED'];
export function integer(x:unknown,max=100000000){const n=Number(x);if(!Number.isSafeInteger(n)||n<0||n>max)throw Error('INVALID_QUANTITY');return n;}
export function money(x:unknown){const v=String(x??'');if(!/^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(v))throw Error('INVALID_PRICE');return v;}
