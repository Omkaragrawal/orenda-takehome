# 8. Security and compliance

Three things to protect: **borrowers' personal data** (DPDP), **each organisation's data from every other
organisation**, and **the money**. Tax and lending regulation appear only as system behaviour; Orenda's CA and legal
team own the rules (A-01, A-34).

## 8.1 DPDP and related technology obligations

| Obligation | What the system does |
|---|---|
| **Consent before processing (DPDP)** | Two OTP consents from the borrower's own mobile, each against a versioned notice: first to Orenda, before any document is uploaded; then **per lender**, before anything is shared with that lender. The adapter checks for a live `consent` row before every outbound call. The ops console only allows a manual portal upload for a lender with live consent, and logs every download. |
| **Consent that an agent can't fake** | The borrower's mobile can't be the mobile of any agent on the platform (one lookup in the shared `mobile` table). One mobile used for many borrowers is flagged. OTP proof (time, IP, device) is kept. Ops calls back a sample of borrowers every week. |
| **Purpose limitation and minimisation** | Borrower data is used only to apply to the lenders consented to. Orenda keeps only basic borrower data long term (A-33). |
| **Withdrawal of consent** | One action stops all future sharing with that lender, and the lender is told through its adapter or by ops. Data already shared is the lender's responsibility. |
| **Personal data in logs that can't be edited** | The audit log records who did what, record IDs and which fields changed, never the personal values themselves (personal fields appear as tokens). Raw lender payloads have their personal fields encrypted with a per-customer data key and are deleted after 90 days; the cleaned-up status history is what's kept. Application logs redact personal fields. So an erasure never needs to touch the hash-chained audit log or the Object Lock copy. |
| **Erasure vs. records the law requires** | DPDP allows keeping what another law requires. Commission, payout, invoice and TDS records are kept for the statutory period. They hold IDs, amounts and the customer's minimum identifiers (A-33). On an erasure request, everything else is deleted: documents, contact details, raw payloads, and the customer's data key, which makes any encrypted copies in backups unreadable. |
| **Retention and erasure** | Documents are pass-through: deleted after the agreed window (A-33). The purge job deletes **every version** of the object, not just adds a delete marker. The DR copy in Hyderabad has a lifecycle rule that expires non-current versions within 7 days. Database backups age out within 35 days. The purge report lists each version deleted. The documents bucket has no Object Lock; only the audit bucket does. |
| **Borrower rights (access, correction, erasure, grievance)** | `disclosure` answers "who has my data". A grievance contact sits on the consent page, and ops handles requests in the console. |
| **Security safeguards** | Encryption at rest (KMS) and in transit (TLS), plus field-level encryption for PAN, bank account and mobile. Phone numbers are looked up through a keyed hash (HMAC-SHA256 with a secret key in AWS Secrets Manager, versioned for rotation); a plain hash of a 10-digit number can be reversed by trying them all. Aadhaar is masked before a document can be shared, so the full number is never kept. Access is by role, and every access is logged. |
| **Breach notification (DPDP and CERT-In)** | One incident record starts every clock: CERT-In within 6 hours (A-31), the Data Protection Board and affected borrowers without delay, lenders as their contracts require. The runbook names who sends what. |
| **Log retention (CERT-In)** | 180 days of system logs kept in India; the audit log longer, in S3 with Object Lock. |
| **Data stays in India** | Production in ap-south-1, DR in ap-south-2. No service that stores data outside India. Observability is CloudWatch in-region. The AI review sends code only, never data ([Part 2](../part-2/ai-review-setup.md)). |
| **Full obligations from 13 May 2027 (A-30)** | All of the above ships in R1, so no change is needed when the date arrives. |

## 8.2 Keeping each organisation's data separate

**Layer 1, the application:** every query is scoped to the caller's organisation, and every object read is checked
against the caller (no "guess the ID" access).

**Layer 2, the database:** PostgreSQL row-level security (RLS) on every tenant table:

```sql
alter table application enable row level security;
alter table application force row level security;

-- Policies are written per database role. A policy with no TO clause applies to every
-- role, which would AND the agent rules onto staff sessions and hide everything from them.

-- Agent sessions, wall 1: the tenant. Every row has an organisation (an independent agent has
-- an organisation of one). Fails closed when the context is missing or empty.
create policy tenant_isolation on application to app_agent
  using (organisation_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- Agent sessions, wall 2: the actor. RESTRICTIVE, so it is ANDed with wall 1 (permissive policies
-- are ORed, which would let a sub-agent see colleagues' rows). One policy per command: an RM acts only on
-- their own applications and their team's (everyone reporting to them), so an RM can view and update a
-- team member's application but never create or delete one for them.
-- actor_owns(): an org admin, the agent themselves, or their org manager (active memberships only).
create policy actor_read   on application as restrictive for select to app_agent
  using (actor_owns(agent_id) or agent_id in (select rm_team_agents()));
create policy actor_insert on application as restrictive for insert to app_agent
  with check (actor_owns(agent_id));
create policy actor_update on application as restrictive for update to app_agent
  using (actor_owns(agent_id) or agent_id in (select rm_team_agents()))
  with check (actor_owns(agent_id) or agent_id in (select rm_team_agents()));
create policy actor_delete on application as restrictive for delete to app_agent
  using (actor_owns(agent_id));

create function actor_owns(row_agent uuid) returns boolean language sql stable as $$
  select current_setting('app.actor_scope', true) = 'org'
      or row_agent = nullif(current_setting('app.agent_id', true), '')::uuid
      or row_agent in (
        select r.agent_id from agent_organisation_role r
        where r.manager_agent_id = nullif(current_setting('app.agent_id', true), '')::uuid
          and r.organisation_id  = nullif(current_setting('app.org_id', true), '')::uuid
          and r.active_from <= current_date
          and (r.active_to is null or r.active_to >= current_date))
$$;

-- Agent sessions, the RM path: an RM can view and update the applications of every agent under them,
-- in any organisation (their team may span organisations). rm_team_agents() reads agent_hierarchy for
-- app.agent_id; it is a SECURITY DEFINER function with a fixed search_path, executable only by
-- app_agent, so agent sessions can't read the hierarchy table directly.
create policy rm_team_read on application for select to app_agent
  using (agent_id in (select rm_team_agents()));
create policy rm_team_update on application for update to app_agent
  using (agent_id in (select rm_team_agents())) with check (agent_id in (select rm_team_agents()));

-- Staff sessions get their own policies, one per staff role.
create policy ops_read on application for select to role_ops using (true);
create policy cxo_read on application for select to role_cxo_readonly using (true);
```

- **The context is set per transaction.** One helper wraps every unit of work in a transaction that starts with
  `SET LOCAL app.org_id`, `app.agent_id` and `app.actor_scope`, so a pooled connection can't carry one request's
  identity into the next. No query runs outside it, and a lint rule enforces that.
- **It fails closed:** if a setting is missing or empty, `nullif(...)` makes it null and the policy matches no rows,
  rather than raising an error or matching everything.
- **The app's database role is not the table owner and has no `BYPASSRLS`.** Migrations run as a separate owner
  role.
- **Staff use the same connection pool.** The transaction helper also runs `SET LOCAL ROLE` to a staff role
  (`role_ops`, `role_finance`, `role_product`, `role_cxo_readonly`). Agent policies are
  written `TO app_agent`, so they never apply to staff. Each staff role has its own policies, matching the matrix in
  §8.3. Staff sessions are audited. One pool, many roles, no extra connections.
- **Two kinds of team.** An org manager's team is inside their organisation, from `agent_organisation_role` (active
  memberships only), and they can work on it. An RM's team is everyone reporting to them, from `agent_hierarchy`,
  and can span organisations. An RM acts only on their own applications and their team's: they can view and update
  a team member's application (and its documents), but not create or delete one for them, and they never see the
  team's earnings.
- **Workers** set the context from the job's payload and re-check that the job's records belong to that
  organisation.
- **Documents** are served through short-lived signed URLs, re-authorised on every click.
- **Foreign keys stay within one organisation.** They are composite, such as `(customer_id, organisation_id)`
  referencing `customer(id, organisation_id)`, so an application can't point at another organisation's customer.
  `organisation_id` is `NOT NULL` everywhere (an independent agent has an organisation of one), so the check always
  runs. PostgreSQL skips a composite foreign key when any of its columns is null.
- **Tests in CI:** read another organisation's rows (must fail); reuse a pooled connection without setting the
  context (must see nothing); export a report as org A (must contain only org A); an RM updates an application of someone
  outside their team, or deletes a team member's application (must fail); an RM updates a team member's application in
  another organisation (must succeed).

## 8.3 Roles and permissions

| Permission | Agent | Org admin | Org manager | RM (senior agent) | Ops | Product | Finance | CXO | Tech/admin |
|---|---|---|---|---|---|---|---|---|---|
| Own applications | ✓ | ✓ | ✓ (team) | ✓ own; view and update (team) | view | — | — | view | — |
| Borrower documents | own | org | team | own, team | while a task needs them | — | — | — | break-glass |
| Agent KYC decision | — | — | — | — | ✓ | — | — | — | — |
| Move an agent to a different RM (saved as a new dated record) | — | — | — | agents below them | ✓ | — | — | — | — |
| Manual lender status, status sheets | — | — | — | — | ✓ | — | — | — | — |
| Lenders, products, journeys | — | — | — | — | view | ✓ | view | view | — |
| Create rate rule (maker) | — | — | — | — | — | ✓ | — | — | — |
| Approve rate rule (checker, not the maker) | — | — | — | — | — | ✓ | — | — | — |
| Upload statements, approve ≤ ₹1 batches | — | — | — | — | — | — | ✓ | — | — |
| Resolve an exception > ₹1, accept a lender shortfall, write off a recovery (maker, then a different checker) | — | — | — | — | — | — | ✓ | — | — |
| Create payout batch (maker) | — | — | — | — | — | — | ✓ | — | — |
| Approve payout batch (checker, not the maker) | — | — | — | — | — | — | ✓ | — | — |
| Own earnings | if visible | org | — | own, if visible; never the team's | — | — | all | all | — |
| Payout mode, sub-agent visibility | — | ✓ | — | — | — | — | — | — | — |
| Dashboards | — | org | team | team | ops | product | finance | all | system |
| Config, logs | — | — | — | — | — | — | — | — | ✓ |

**Break-glass:** tech gets time-limited access to production data only with a reason and a second person's approval.
The access is logged and reviewed every week.

## 8.4 Protecting the money

| Risk | Control |
|---|---|
| A wrong or fraudulent rate | Maker-checker within product (two different people). Rules are versioned. Past payouts keep their rule version. |
| A payout sent twice | An idempotency key on each payout line. On a bank timeout, **look up the original transfer by its reference before any retry**. |
| A payout to the wrong account | A bank account change needs a penny drop and a 48-hour cooling-off, and the payee is told on their old contact details. A payout line freezes the account version at approval. A payee whose account changed in the last 7 days is held for finance to approve. |
| A bank outcome nobody knows | Every send is a `payout_attempt` with its own reference. `paid` is posted only on confirmed settlement. An unknown outcome is looked up with the bank before any retry. |
| A payout for money not received | Release only after the lender's payment is matched (A-02). |
| Silent edits to history | Payout events, journal entries, postings and the audit log are append-only (no UPDATE or DELETE grants, and a trigger as well). Corrections are new rows. |
| Books not balancing | A constraint trigger checks every entry sums to zero, and a daily trial balance plus a bank-to-ledger check alert on any difference. |
| A large or unusual batch | Maker-checker on every batch. Batches above a limit need a second finance approver. |
| Insider tampering with logs | The audit log is hash-chained (each row stores the previous row's hash) and copied to S3 Object Lock, which nobody can alter or delete during retention. |

## 8.5 Application security basics

- **Webhooks:** signature check (HMAC or the lender's scheme), an IP allow-list where the lender supports it, and
  replay protection through the idempotency key.
- **Edge:** WAF with rate limits and bot rules. OTP attempts limited per mobile number and per IP.
- **Kafka:** brokers in private subnets, TLS between every client and broker, one SASL/SCRAM user per service
  with topic ACLs, encrypted EBS volumes. Messages carry record IDs, not borrower data.
- **Secrets:** stored in AWS Secrets Manager. Nothing lives in code or environment files. Keys are rotated.
- **Least-privilege IAM** per service, and no wildcard policies (checked in CI).
- **CI checks:** dependency and container scanning; secret scanning on every PR; migrations checked by a linter.
- **No borrower data in logs.** PII fields are redacted by the logger. Lower environments use synthetic data, never
  copies of production.
- **AI-assisted code** goes through the AI review and the deterministic gates in [Part 2](../part-2/ai-review-setup.md).
