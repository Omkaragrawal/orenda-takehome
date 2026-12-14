-- Runs after all migrations in CI (ci-gates.yml, job "migrations").
-- Every table with an organisation_id column is a tenant table and must have:
--   organisation_id NOT NULL, row-level security enabled AND forced, and at least one policy.
-- bank_account is the one exception to NOT NULL: it belongs to exactly one of an
-- organisation or an agent (CHECK num_nonnulls(organisation_id, agent_id) = 1).
do $$
declare
  bad text;
begin
  select string_agg(c.relname, ', ' order by c.relname) into bad
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
  join pg_attribute a on a.attrelid = c.oid and a.attname = 'organisation_id' and not a.attisdropped
  where c.relkind in ('r', 'p')
    and (   (not a.attnotnull and c.relname <> 'bank_account')
         or not c.relrowsecurity
         or not c.relforcerowsecurity
         or not exists (select 1 from pg_policy p where p.polrelid = c.oid));

  if bad is not null then
    raise exception 'Tenant tables without NOT NULL organisation_id, forced RLS or a policy: %', bad;
  end if;
end $$;
