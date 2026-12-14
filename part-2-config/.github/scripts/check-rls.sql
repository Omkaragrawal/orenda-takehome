-- Runs after all migrations in CI (ci-gates.yml, job "migrations"), from main's copy.
-- Structural check only; the tenant-isolation test suite checks behaviour (cross-tenant reads and
-- writes, missing context, RM read-only access) with the real application roles.
--
-- 1. Every table in public is either a tenant table or listed as global below. A new table that
--    is in neither list fails, so a tenant table can't slip through by missing organisation_id.
-- 2. Every tenant table has organisation_id NOT NULL, row-level security enabled AND forced,
--    and at least one policy. bank_account is the one nullable exception (it belongs to exactly
--    one of an organisation or an agent: CHECK num_nonnulls(organisation_id, agent_id) = 1).
-- 3. No policy applies to PUBLIC, and no agent policy is simply "true".
do $$
declare
  global_tables text[] := array[
    'mobile', 'app_user', 'otp', 'role', 'permission', 'user_role', 'lender', 'lender_product',
    'lender_product_journey', 'lender_status_map', 'lender_status_transition', 'lender_rate_rule',
    'lender_rate_slab', 'lender_slab_state', 'ledger_account', 'journal_entry', 'posting',
    'statement', 'statement_line', 'bank_receipt', 'receipt_allocation', 'recon_match',
    'recon_exception', 'payout_batch', 'payout_attempt', 'gst_document', 'agent_hierarchy',
    'agent_manager_assignment', 'organisation', 'agent', 'kyc_check', 'audit_log', 'outbox',
    'adonis_schema', 'adonis_schema_versions'];
  bad text;
begin
  -- 1. unclassified tables
  select string_agg(c.relname, ', ' order by c.relname) into bad
  from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
  where c.relkind in ('r', 'p')
    and c.relname <> all (global_tables)
    and not exists (select 1 from pg_attribute a
                    where a.attrelid = c.oid and a.attname = 'organisation_id' and not a.attisdropped);
  if bad is not null then
    raise exception 'Tables that are neither tenant tables (no organisation_id) nor listed as global: %', bad;
  end if;

  -- 2. tenant tables
  select string_agg(c.relname, ', ' order by c.relname) into bad
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
  join pg_attribute a on a.attrelid = c.oid and a.attname = 'organisation_id' and not a.attisdropped
  where c.relkind in ('r', 'p')
    and c.relname <> all (global_tables)
    and (   (not a.attnotnull and c.relname <> 'bank_account')
         or not c.relrowsecurity
         or not c.relforcerowsecurity
         or not exists (select 1 from pg_policy p where p.polrelid = c.oid));
  if bad is not null then
    raise exception 'Tenant tables without NOT NULL organisation_id, forced RLS or a policy: %', bad;
  end if;

  -- 3. policies for everyone, or agent policies that let every row through
  select string_agg(p.tablename || '.' || p.policyname, ', ') into bad
  from pg_policies p
  where p.schemaname = 'public'
    and ('public' = any (p.roles) or ('app_agent' = any (p.roles) and coalesce(p.qual, p.with_check) = 'true'));
  if bad is not null then
    raise exception 'Policies that apply to PUBLIC, or agent policies that are just "true": %', bad;
  end if;
end $$;
