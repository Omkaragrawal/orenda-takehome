# ruleid: no-bypass-rls
alter role app_agent bypassrls;
# ruleid: no-disable-rls
alter table application disable row level security;
# ruleid: policy-needs-role
create policy everyone on application using (true);

# ok: no-disable-rls
alter table application force row level security;
# ok: policy-needs-role
create policy tenant_isolation on application to app_agent using (organisation_id = nullif(current_setting('app.org_id', true), '')::uuid);
