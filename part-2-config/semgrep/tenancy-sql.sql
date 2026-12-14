# ruleid: no-bypass-rls
alter role app_agent bypassrls;
# ruleid: no-disable-rls
alter table application disable row level security;
# ruleid: policy-needs-role
create policy everyone on application using (true);

# ok: no-bypass-rls
-- the app role is created with nobypassrls; never grant bypassrls
# ok: no-bypass-rls
create role app_agent nologin nobypassrls;
# ruleid: policy-needs-role
create policy everyone2 on public.payout_line using (true);
# ruleid: policy-to-public
create policy p on application to public using (true);
# ok: no-disable-rls
alter table application force row level security;
# ok: policy-needs-role
create policy tenant_isolation on application to app_agent using (organisation_id = nullif(current_setting('app.org_id', true), '')::uuid);
