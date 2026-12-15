# 2. Database design

One PostgreSQL database, owned by one modular AdonisJS application. Each module owns its tables (see
[01-architecture.md](01-architecture.md)). All money is stored as integer **paise** (`bigint`) and all rates as
**percentages** in an exact decimal (`numeric(6,4)`, so 2.5% is stored as `2.5000`). Nothing in a money path is a
float. Every calculated amount (base × rate ÷ 100) is rounded half-up to the paisa, once per calculated row.

**Terms:**
- **Organisation:** an agency (the brief's "network"). It has its own record, with its PAN, GST and bank details.
  Every organisation has one agent registered as its admin.
- **Agent:** a person who sells loans. Every agent belongs to an organisation, as its admin, a manager or a
  sub-agent. An independent agent gets an **organisation of one** (`kind = individual`) with themselves as admin, so
  every tenant row has an organisation.
- **RM (relationship manager):** a senior agent who brings in and looks after other agents, in any organisation.
  An RM is the same `agent` record with the `rm` role, and may sell loans too. RMs act only on their own applications
  and their team's (everyone reporting to them, in any organisation), and earn nothing on the team's loans. An RM's own manager is also an agent.
- **Payee:** whoever receives a payout, either an organisation or an agent. This is a role, not a table.
- **Customer:** the borrower.
- **Journey:** a lender product's variant (for example "10 Sec" or "Prime-OD"). Rates are set per lender + product +
  journey.

The diagrams show the main relationships and key fields. Every table is listed in §2.3.

## 2.1 Core entities

```mermaid
erDiagram
    mobile ||--o{ app_user : "logs in with"
    mobile ||--o{ customer : "belongs to"
    app_user ||--o| agent : "is"
    organisation ||--o{ agent_organisation_role : "members"
    agent ||--o{ agent_organisation_role : "belongs via"
    organisation ||--o{ bank_account : "paid into"
    agent ||--o{ bank_account : "paid into"
    agent ||--o{ agent_manager_assignment : "is looked after via"
    agent |o--o{ agent_manager_assignment : "looks after (RM)"
    agent ||--o{ agent_hierarchy : "everyone under them"
    agent ||--o{ application : "creates"
    customer ||--o{ application : "applies in"
    customer ||--o{ consent : "gives"
    application ||--o{ document : "carries"
    application ||--o{ application_lender : "sent to (max 5)"
    lender ||--o{ lender_product : "offers"
    lender_product ||--o{ lender_product_journey : "has"
    lender_product_journey ||--o{ application_lender : "applied under"
    consent ||--o{ application_lender : "allows"
    application_lender ||--o{ status_event : "timeline"
    lender_event_raw ||--o{ status_event : "produces"
    application_lender ||--o{ document_request : "asks for"
    application_lender ||--o{ disbursal : "ends in (versions)"
    statement ||--o{ statement_line : "contains"
    statement_line |o--o| recon_match : "matched to"
    disbursal |o--o{ recon_match : "matched by"
    bank_receipt ||--o{ receipt_allocation : "split into"
    statement_line ||--o{ receipt_allocation : "funded by"
    recon_match ||--o| recon_exception : "raises"

    mobile {
        uuid id PK
        bytea number_enc
        text number_hmac UK "keyed hash"
        timestamptz verified_at
    }
    app_user {
        uuid id PK
        uuid mobile_id FK
        text kind "agent or staff"
        text sso_subject "staff only"
    }
    organisation {
        uuid id PK
        text kind "agency or individual"
        text name
        bytea pan_enc
        text gstin
        bool gst_registered
        text payout_mode "org_only or separate, null if individual"
        bool sub_agent_earnings_visible
        text status
    }
    agent {
        uuid id PK
        uuid user_id FK
        bytea pan_enc
        bool gst_registered
        text status "pending_kyc, live, suspended"
    }
    agent_organisation_role {
        uuid agent_id FK
        uuid organisation_id FK
        text role "admin, manager, sub_agent"
        uuid manager_agent_id FK
        date active_from
        date active_to
    }
    agent_manager_assignment {
        uuid agent_id FK
        uuid sourcing_manager_agent_id FK "the RM who brought them in"
        uuid current_manager_agent_id FK "the RM who looks after them now"
        date active_from
        date active_to
    }
    agent_hierarchy {
        uuid ancestor_agent_id FK "an RM, or an RM's manager"
        uuid descendant_agent_id FK "everyone below them"
        int depth
    }
    customer {
        uuid id PK
        uuid mobile_id FK
        uuid organisation_id FK "tenant, never null"
        uuid agent_id FK
        bytea pan_enc
    }
    consent {
        uuid id PK
        uuid customer_id FK
        uuid lender_id FK "null = consent to Orenda itself"
        int notice_version
        timestamptz granted_at
        timestamptz withdrawn_at
    }
    application {
        uuid id PK
        uuid organisation_id FK "tenant, never null"
        uuid agent_id FK
        uuid customer_id FK
        bigint amount_paise
    }
    application_lender {
        uuid id PK
        uuid organisation_id FK
        uuid agent_id FK
        uuid application_id FK
        uuid lender_id FK
        uuid lender_product_journey_id FK
        uuid consent_id FK
        text arn "lender reference"
        text lender_application_ref
        text canonical_status
        timestamptz tat_due_at
        int tat_remaining_seconds "kept while paused"
    }
    disbursal {
        uuid id PK
        uuid organisation_id FK
        uuid agent_id FK
        uuid application_lender_id FK
        int version
        text arn
        bigint disbursed_paise
        bigint net_disbursed_paise "commission base"
        date disbursed_on
    }
    statement_line {
        uuid id PK
        uuid statement_id FK
        text arn
        bigint amount_paise "negative for clawbacks"
        bigint gst_paise
    }
    bank_receipt {
        uuid id PK
        uuid lender_id FK
        text utr UK
        bigint amount_paise
    }
    receipt_allocation {
        uuid bank_receipt_id FK
        uuid statement_line_id FK
        bigint amount_paise
    }
    recon_match {
        uuid id PK
        uuid statement_line_id FK "null for missing_loan"
        uuid disbursal_id FK "null for unknown_loan"
        uuid gst_document_id FK "for credit-note lines"
        bigint expected_paise
        bigint actual_paise
        text class
    }
```

## 2.2 Rules, payout events and the ledger

```mermaid
erDiagram
    lender_product_journey ||--o{ lender_rate_rule : "priced by"
    lender_product_journey ||--o{ agent_rate_rule : "paid out by"
    lender_rate_rule ||--|{ lender_rate_slab : "slabs"
    agent_rate_rule ||--|{ agent_rate_slab : "slabs"
    agent_rate_rule ||--o{ agent_slab_state : "tracks volume"
    lender_rate_rule ||--o{ lender_slab_state : "tracks volume"
    disbursal ||--o{ payout_event : "history"
    lender_rate_rule ||--o{ payout_event : "explains"
    agent_rate_rule |o--o{ payout_event : "explains"
    payout_event }o--o| journal_entry : "posts"
    journal_entry ||--|{ posting : "lines"
    ledger_account ||--o{ posting : "on"
    payout_event |o--o{ posting : "tagged"
    payout_batch ||--o{ payout_line : "contains"
    payout_line ||--|{ payout_line_item : "made of"
    payout_event ||--o| payout_line_item : "paid in"
    payout_line ||--o{ payout_attempt : "sent as"
    bank_account ||--o{ payout_line : "frozen at approval"
    disbursal ||--o{ gst_document : "invoiced or credited"

    lender_rate_rule {
        uuid id PK
        uuid lender_product_journey_id FK
        int version
        date effective_from
        date effective_to
        text slab_basis "null when flat"
        text slab_scope "journey, product or lender"
        text shortfall_policy "pass_to_payees or orenda_absorbs"
        uuid created_by
        uuid approved_by "must differ from created_by"
    }
    agent_rate_rule {
        uuid id PK
        uuid lender_product_journey_id FK
        text scope "default, organisation, agent"
        uuid organisation_id FK
        uuid agent_id FK
        int version
        date effective_from
        date effective_to
        text slab_basis "null when flat"
        text slab_scope "journey, product or lender"
        uuid created_by
        uuid approved_by "must differ from created_by"
    }
    agent_rate_slab {
        uuid id PK
        uuid agent_rate_rule_id FK
        bigint from_paise
        bigint to_paise "null = no upper limit"
        decimal rate_pct "numeric(6,4), e.g. 2.5000"
    }
    agent_slab_state {
        uuid agent_rate_rule_id FK
        text scope_key "the journey, product or lender the volume covers"
        uuid organisation_id FK "beneficiary: org total"
        uuid agent_id FK "or beneficiary: agent share"
        text month "IST calendar month"
        bigint volume_paise
        uuid current_slab_id FK
        int reprice_seq "bumped on every reprice"
    }
    lender_slab_state {
        uuid lender_rate_rule_id FK
        text scope_key "the journey, product or lender the volume covers"
        text month "IST calendar month"
        bigint volume_paise "Orenda's volume with the lender"
        uuid current_slab_id FK
        int reprice_seq
    }
    payout_event {
        uuid id PK
        uuid application_lender_id FK "the loan, the same across disbursal versions"
        uuid disbursal_id FK
        text party "lender, organisation, agent"
        uuid organisation_id FK "tenant; the payee when party is organisation"
        uuid agent_id FK "the payee when party is agent"
        text event_type
        bigint amount_paise "signed delta"
        bigint gst_paise
        bigint tds_paise
        uuid lender_rule_id FK
        uuid agent_rule_id FK
        uuid recon_match_id FK
        uuid journal_entry_id FK "null for memo events"
        uuid corrects_event_id FK
        text idempotency_key UK
    }
    posting {
        uuid id PK
        uuid journal_entry_id FK
        uuid ledger_account_id FK
        uuid payout_event_id FK "which loan this line is for"
        bigint amount_paise "debit positive, credit negative"
    }
    ledger_account {
        uuid id PK
        text account_type
        text entity_type "lender, organisation, agent, none"
        uuid entity_id
    }
    payout_line {
        uuid id PK
        uuid payout_batch_id FK
        text party "organisation or agent"
        uuid organisation_id FK
        uuid agent_id FK
        uuid bank_account_id FK "frozen at approval"
        bigint commission_paise
        bigint gst_paise
        bigint commission_recovery_paise
        bigint gst_recovery_paise
        bigint taxable_commission_paise "commission minus commission recovery"
        bigint tds_paise
        bigint net_paise "what the bank sends"
        text status "approved, sent, settled, failed, unknown"
        text idempotency_key UK
    }
    payout_line_item {
        uuid payout_line_id FK
        uuid payout_event_id FK "UNIQUE: an event is paid once"
        bigint commission_paise "positive release or negative recovery"
        bigint gst_paise
        bigint tds_paise
    }
    payout_attempt {
        uuid id PK
        uuid payout_line_id FK
        text bank_request_ref UK
        text outcome "accepted, settled, rejected, unknown"
        text utr
    }
```

## 2.3 Tables by area

### People, organisations and access
| Table | Key fields | Notes |
|---|---|---|
| `mobile` | encrypted number, `number_hmac` (UNIQUE: HMAC-SHA256 with a secret key held in AWS Secrets Manager, with a key version for rotation), `verified_at` | One row per phone number. Used by app users (agents, staff) and customers. Lets the system see at once when a customer's number is an agent's number. Unique per key version. During a key rotation, lookups try both versions while rows are re-keyed in the background, then the old key is retired. |
| `app_user` | `mobile_id`, email, kind (agent or staff), `sso_subject` | Agents log in with OTP. Staff log in with SSO through Orenda's identity provider. |
| `otp` | `mobile_id`, purpose (login, consent), `code_hash`, `expires_at`, attempts | Our own OTP: hashed, short expiry, limited attempts per mobile and per IP. |
| `organisation` | `kind` (agency, individual), name, `pan_enc`, `gstin`, `gst_registered`, `payout_mode`, `sub_agent_earnings_visible`, status | An agency's own details. Can't go live without its admin agent and its KYC. An `individual` organisation is an independent agent's organisation of one: it has exactly that one agent, no PAN, GST, payout mode or bank account of its own, goes live on its agent's KYC, and the agent is paid directly under their own PAN (the payee is always that agent). |
| `agent` | `user_id`, `pan_enc`, `gst_registered`, status | The agent's own details. Can't go `live` without approved KYC. |
| `agent_organisation_role` | agent, organisation, role (admin, manager, sub_agent), `manager_agent_id`, active dates | Membership. Every organisation has an `admin` row from the start. History is kept by dates. |
| `kyc_check` | organisation or agent, PAN check, Aadhaar-based check reference (masked), penny-drop result, reviewer, decided_at | Only results and references, never the full Aadhaar number. |
| `bank_account` | organisation or agent (exactly one), encrypted account, IFSC, penny-drop result, `active_from` (after a 48-hour cooling-off) | A change creates a new row. A payout line points to the exact row it was approved with. |
| `agent_manager_assignment` (+ history by dates) | agent, `sourcing_manager_agent_id`, `current_manager_agent_id`, active dates | The RM hierarchy, made of agents. Which RM brought the agent in and who looks after them now; the RM's own manager is the RM's row here. One active row per agent. An agent can be moved to a different RM by **any RM above them in the hierarchy, or by ops**; each move ends the current row and adds a new dated one, with who made it, so the history is never edited. A trigger rejects a change that would make an agent their own manager, directly or further up. |
| `agent_hierarchy` | `ancestor_agent_id`, `descendant_agent_id`, `depth` | Everyone under each RM, at any depth, kept up to date in the same transaction as an assignment change. It lets row-level security answer "is this agent in my team?" with one indexed lookup. Every move takes one lock on the hierarchy, so two moves can't race into a cycle. |
| `role`, `permission`, `user_role` | role → permission, user → role with an optional scope | Matrix in [08-security-compliance.md](08-security-compliance.md). |

**Upgrading an agent to an organisation:**
1. An independent agent (an organisation of one) asks to become an agency.
2. A new `organisation` of kind `agency` is created with its own PAN, GST and bank account.
3. A new agent is registered as its admin.
4. The original agent and its organisation of one, with their loans, payouts and TDS history under the agent's own
   PAN, stay as they were and aren't moved.
5. New business is done through the organisation.

### Customers, consent, applications and documents
| Table | Key fields | Notes |
|---|---|---|
| `customer` | `mobile_id`, `organisation_id` (the tenant, never null), `agent_id`, encrypted PAN | The borrower. Minimum kept long term (A-33). |
| `consent` | customer, `lender_id` (null = consent to Orenda itself), `notice_version`, OTP proof (time, IP, device), `granted_at`, `withdrawn_at` | Consent to Orenda comes before any document upload. Consent per lender comes before any sharing. |
| `disclosure` | consent, application_lender, data categories shared, `shared_at`, channel (API or ops portal upload) | Answers "who has my data". |
| `application` | agent, organisation, customer, product, amount | |
| `document` | application, type, `s3_key`, `scan_status` (pending, clean, rejected), `aadhaar_masked`, `purge_after`, `purged_at` | Shareable only once `clean` and masked. |

### Lenders and tracking
| Table | Key fields | Notes |
|---|---|---|
| `lender`, `lender_product`, `lender_product_journey` | integration type (api, portal, email, sheet), TAT per stage, `lender_tds_rate_pct` (the TDS the lender deducts from what it pays us) | Managed by product. |
| `application_lender` | see diagram | **One row per application per lender**: one application sent to 3 lenders is 1 application and 3 rows. Each row holds that lender's ARN, status, timeline and TAT clock. UNIQUE(application_id, lender_id); at most 5 per application (A-14). TAT pause: on the first open document request, save the remaining seconds; when the last one is fulfilled, `tat_due_at = now + remaining` in business hours. |
| `lender_event_raw` | `lender_id`, `idempotency_key`, `source` (webhook, api_poll, ops, sheet), `payload`, `signature_ok`, `received_at`, `processed_at` | UNIQUE(lender_id, idempotency_key). Stored before anything else. Personal fields in the payload are encrypted with that customer's data key, and the raw payload is deleted after 90 days. The cleaned-up `status_event` history is what's kept. |
| `lender_status_map` | lender status name → canonical status, versioned | |
| `lender_status_transition` | `from_status`, `to_status`, optional lender override; `rank` on milestone statuses | The explicit list of allowed moves decides apply or ignore, so a loop such as underwriting → documents needed → underwriting is allowed if it's listed. Rank is used only to spot stale events on milestones (approved, disbursed). |
| `status_event` | application_lender, raw event, lender status, canonical status, `lender_occurred_at`, `outcome` (applied, ignored_stale, ignored_duplicate, needs_review) | The per-lender timeline. Ignored events stay visible. |
| `document_request` | application_lender, documents asked for, `requested_at`, `fulfilled_at` | Routed only to the agent of that application. |
| `disbursal` | see diagram | **The loan the lender actually paid out**: Disbursed Amt, Net Disbursed, date, ARN. Commission is calculated from it and statement lines are matched to it. It's separate from `application_lender` because most of those never disburse, and because a lender's correction creates a new version instead of overwriting the amount. |

### Rules, events and the ledger
| Table | Key fields | Notes |
|---|---|---|
| `lender_rate_rule` + `lender_rate_slab` | journey, version, effective dates, slabs, `shortfall_policy` | What the lender pays Orenda (the lender-product commission rate log). The shortfall policy decides who bears an accepted lender shortfall (A-16). |
| `agent_rate_rule` + `agent_rate_slab` | journey, scope, version, effective dates, slabs | What Orenda pays out (the agent commission rate log). |
| `lender_slab_state`, `agent_slab_state` | rule, beneficiary (agent side only), IST month, volume, current slab, `reprice_seq` | Only for rules with slabs switched on. Separate tables so each has a real foreign key to its rule. Volume is counted over the rule's `slab_scope`: the journey, the whole product, or everything with that lender. Locked while repricing; `reprice_seq` goes up on every reprice and is part of the retry-safety key. One row per scope, beneficiary and month (`scope_key`), so two rules over the same product share one volume count. |
| `payout_event` | see diagram | **Append-only money history** (the application-payout log). Amounts are signed deltas. A correction is a new row pointing at what it corrects. |
| `application_payout_summary` | table kept in step with the events (§2.7) | What finance reads. Only the money module writes to it, in the same transaction as each event. |
| `ledger_account` | `account_type`, `entity_type` (lender, organisation, agent), `entity_id` | One account per lender and per payee (sub-ledgers). |
| `journal_entry`, `posting` | entry type, `idempotency_key`; postings with signed paise, each tagged with its payout event | A **journal entry** is one business transaction. A **posting** is one line of it: one account and one amount. The postings of an entry always add up to zero (example below). |
| `payout_batch` | maker, checker, status, bank file hash | Approval freezes the lines, amounts and bank accounts. |
| `payout_line`, `payout_line_item` | one line per payee per batch, made of items (one per payout event) | Shows exactly which loans a transfer paid and which recoveries it netted. Commission and GST are kept apart throughout: TDS is computed on the taxable commission only (commission minus commission recovered), never on GST, and split across the positive items. A payee's GST is paid only against their uploaded GST invoice. |
| `payout_attempt` | bank request reference, outcome, UTR | Every send attempt is recorded. `paid` is posted only on a settled outcome. |
| `gst_document` | kind (invoice to lender, credit note to lender, payee invoice, payee credit note), counterparty, taxable, GST, number | |

**A posting, by example.** The journal entry "Ravi paid on 12 Feb" has three postings:

| Account | Amount | Meaning |
|---|---|---|
| payee_payable:Ravi | +₹16,000 | Orenda now owes Ravi ₹16,000 less |
| tds_payable | −₹320 | Orenda owes the government ₹320 |
| bank | −₹15,680 | Money left Orenda's bank account |
| **Sum** | **0** | |

**How the agent rate is worked out** (decisions D4, D14 in [04-decisions](04-decisions.md)):
1. **The organisation total.** Take the most specific approved rule in force on the disbursal date: an
   `organisation` override, else the `default`. For an organisation of one, the same lookup uses the
   agent's `agent` override, else the `default`, and that is the agent's whole payout.
2. **In `separate` mode, the sub-agent's share.** Take that sub-agent's `agent` override. The organisation keeps
   total minus share.
3. **Guard:** if the share is more than the total, the calculation stops and raises an exception to product. It
   never pays a negative organisation share.

Ledger account types: `lender_receivable`, `commission_revenue`, `commission_expense`, `payee_payable`,
`recovery_receivable`, `tds_payable`, `tds_receivable` (TDS lenders deduct from what they pay us), `gst_output`,
`gst_input`, `gst_input_pending_invoice`, `gst_input_reversal_pending`, `bank`.

### Reconciliation
| Table | Key fields | Notes |
|---|---|---|
| `statement` | lender, month, file `s3_key`, file hash (UNIQUE per lender and month), `parser_template_version`, status | |
| `statement_line` | ARN, signed amount, GST, raw row | A negative line is a clawback the lender took back. |
| `bank_receipt` | lender, UTR, amount, `received_at` | From the bank statement. |
| `receipt_allocation` | receipt → statement line, amount | **Cash proof.** The sum of allocations can't exceed the receipt. Unallocated cash stays unapplied. A loan is released only when its line is fully allocated. |
| `recon_match` | statement line ↔ disbursal (or ↔ credit note), expected, actual, class | Either side can be empty (missing or unknown loans). Expected cash = commission + GST − the lender's TDS at its configured rate. A difference only in TDS is its own class (`lender_tds_mismatch`), separate from a real short payment. |
| `recon_exception` | match, delta, assignee, resolution, maker, checker, `small_delta_batch_id` | Resolutions above ₹1 need a second finance approver. |

### Cross-cutting
| Table | Notes |
|---|---|
| `audit_log` | Who did what: actor, action, record IDs and which fields changed. Never personal data itself; personal fields appear as tokens. Hash-chained and copied to S3 Object Lock, which is why personal data must never be written to it. |
| `outbox` | Written in the same transaction as the change, then relayed to Kafka. |

## 2.4 Rules the database enforces

| Rule | How |
|---|---|
| A webhook stored twice is stored once | UNIQUE(`lender_id`, `idempotency_key`); insert `ON CONFLICT DO NOTHING`. |
| No lender gets the same application twice; at most 5 lenders | UNIQUE(`application_id`, `lender_id`) on `application_lender`. The count check runs under a row lock on the application. |
| Every journal entry balances | A `DEFERRABLE INITIALLY DEFERRED` constraint trigger checks `sum(amount_paise) = 0` per entry at commit. A plain CHECK can't span rows. |
| Money history is never edited | No UPDATE or DELETE grants on `payout_event`, `journal_entry`, `posting`, `payout_line_item`, `audit_log`; a trigger rejects them too. |
| A payout event is paid once | UNIQUE(`payout_event_id`) on `payout_line_item`. UNIQUE `idempotency_key` on events, journal entries and payout lines (e.g. `release:{disbursal}:{payee}:{lender_rule_v}:{agent_rule_v}`). A recovery taken across several payouts is several `recovered` events, one per payout line item, each capped at what is still owed, under a lock on that payee's recovery account. |
| Cash can't be allocated twice | A trigger keeps `sum(receipt_allocation.amount) ≤ bank_receipt.amount`. |
| A rate goes live only after a second person approves it | CHECK `approved_by <> created_by`. Approved versions of the same rule can't overlap in time (`EXCLUDE USING gist` on the effective date range). |
| A bank account or payee is exactly one of organisation or agent | CHECK `num_nonnulls(organisation_id, agent_id) = 1` on `bank_account`. On `payout_event` and `payout_line`, `organisation_id` is always the tenant (never null) and `agent_id` is set exactly when `party = 'agent'`. |
| An organisation always has an admin | Registration creates the organisation and its admin role in one transaction. A trigger blocks ending the last active admin role. |
| An organisation of one stays consistent | CHECK: `kind = 'agency'` requires `pan_enc` and `payout_mode`; `kind = 'individual'` requires `pan_enc`, `gstin` and `payout_mode` to be null. Triggers: an individual organisation has exactly one active membership (its admin) and no `bank_account` rows, and an `organisation`-scope agent rate rule can't point at one (product sets an `agent` override instead). It stores `sole_agent_id`, which never changes; its membership and payouts must match it. |
| Every tenant row has an organisation | `organisation_id NOT NULL` on every tenant table. An independent agent has an organisation of one, so there's no null case. |
| Rows of one organisation can't point at another's | Composite foreign keys such as `(customer_id, organisation_id)` → `customer(id, organisation_id)`. They always apply because `organisation_id` is never null (PostgreSQL skips a composite foreign key check when any of its columns is null). |
| Each organisation sees only its own data | Row-level security (see 08). |
| No floats | Money columns are `bigint` paise; rates are exact decimals (`numeric(6,4)` percentages). |

## 2.5 Explaining a payout months later

Question from finance in October: *"Why did Ravi get ₹15,680 on 12 Feb?"* Every step below is a join, not a search.

| Step | Row | What it shows |
|---|---|---|
| 1 | `payout_line` in batch PB-2027-02-12 + its `payout_attempt` | Ravi: gross ₹16,000, recovery ₹0, taxable ₹16,000, TDS 2% = ₹320, net ₹15,680. Sent to bank account version 2 (frozen at approval), settled, UTR on record. |
| 2 | `payout_line_item` → `payout_event` `released` for L-1001 | The line paid exactly one loan |
| 3 | `agent_rate_rule` v3 (scope agent, Ravi, Lender A PL Standard) | 1.6%, effective 1 Jan 2027, created by product user P1, approved by P2 |
| 4 | `lender_rate_rule` v2 (Lender A PL Standard) | 2.5% on Net Disbursed |
| 5 | `disbursal` L-1001 v1 | Net Disbursed ₹10,00,000 on 12 Jan 2027, ARN `LA-778201` |
| 6 | `recon_match` → `statement_line` → `receipt_allocation` → `bank_receipt` | Lender A's January statement line for that ARN (₹25,000 + ₹4,500 GST, less ₹500 TDS deducted by the lender), fully paid out of the bank receipt with UTR … on 10 Feb |
| 7 | `status_event` timeline → `lender_event_raw` | The "disbursed" webhook from Lender A, with its original payload |

A rule changed later doesn't affect this answer, because events point to the rule **version** in force.

## 2.6 Worked loan L-1001 in the ledger

L-1001: Lender A, PL, journey Standard. Disbursed ₹11,00,000, **Net Disbursed ₹10,00,000**. Lender A pays 2.5% =
₹25,000 + GST and deducts its own TDS of 2% from what it pays us. The organisation Acme Associates is paid
`separate`: the organisation total is the 2% default = ₹20,000. Ravi, a sub-agent, has an override of 1.6% =
₹16,000, and Acme keeps 0.4% = ₹4,000. Ravi isn't GST-registered; Acme is. TDS 2% and GST 18% are example rates
(A-10, A-11, A-17).

**When each amount is owed and paid:** the commission is **owed to Ravi and Acme from the day the loan is disbursed**
(12 Jan), and paid only after Lender A pays Orenda for that loan (A-02). TDS is deducted, and paid to the government,
when Orenda transfers the money (A-10). The clawback (20 Mar) and the next payout (12 Apr) fall on either side of the
31 Mar financial year end, so this example also shows the year-end rule for TDS.

Amounts are in ₹ for reading and stored in paise. Dr = debit (+), Cr = credit (−).

| # | Date | Event | Dr | Cr |
|---|---|---|---|---|
| 1 | 12 Jan | `accrued`: L-1001 disbursed. Ravi and Acme are owed their commission from today, payable once Lender A pays. Acme's GST is owed against its invoice | commission_expense 20,000; gst_input_pending_invoice 720 | payee_payable:Ravi 16,000; payee_payable:Acme 4,720 |
| 2 | 31 Jan | `invoiced`: GST invoice to Lender A | lender_receivable:LenderA 29,500 | commission_revenue 25,000; gst_output 4,500 |
| 3 | 10 Feb | `lender_received`: statement line matched; Lender A paid ₹29,500 less its 2% TDS on ₹25,000 | bank 29,000; tds_receivable:LenderA 500 | lender_receivable:LenderA 29,500 |
| 4 | 10 Feb | `released` to both payees: the amounts owed since 12 Jan can now be paid | memo only, no posting | |
| 5 | 11 Feb | Acme uploads its GST invoice | gst_input 720 | gst_input_pending_invoice 720 |
| 6 | 12 Feb | `paid` Ravi (bank confirms) | payee_payable:Ravi 16,000 | tds_payable 320; bank 15,680 |
| 7 | 12 Feb | `paid` Acme (bank confirms): TDS on the ₹4,000 commission only, never on GST | payee_payable:Acme 4,720 | tds_payable 80; bank 4,640 |
| 8 | 20 Mar | `credit_note` to Lender A (foreclosed on day 67) | commission_revenue 25,000; gst_output 4,500 | lender_receivable:LenderA 29,500 |
| 9 | 20 Mar | `clawback` from both payees (both already paid). Acme's recovery keeps its parts apart: commission ₹4,000, GST ₹720 | recovery_receivable:Ravi 16,000; recovery_receivable:Acme 4,720 | commission_expense 20,000; gst_input_reversal_pending 720 |
| 10 | 25 Mar | Acme's own GST credit note received | gst_input_reversal_pending 720 | gst_input 720 |
| 11 | March | `accrued`: Ravi's other March loans with Lender A (Net Disbursed ₹15,62,500), owed from each disbursal date: organisation total 2% = ₹31,250; Ravi 1.6% = ₹25,000; Acme 0.4% = ₹6,250 + ₹1,125 GST | commission_expense 31,250; gst_input_pending_invoice 1,125 | payee_payable:Ravi 25,000; payee_payable:Acme 7,375 |
| 12 | 31 Mar | `invoiced`: all of Lender A's March loans | lender_receivable:LenderA 1,18,000 | commission_revenue 1,00,000; gst_output 18,000 |
| 13 | 10 Apr | `lender_received`: the March statement nets the credit note. Due ₹1,18,000 − ₹29,500 = ₹88,500. The credit note is from the closed year, so Lender A's TDS is 2% of the new ₹1,00,000 = ₹2,000, and the ₹500 it deducted in February stays as it was (A-17) | bank 86,500; tds_receivable:LenderA 2,000 | lender_receivable:LenderA 88,500 |
| 14 | 10 Apr | `released`: Ravi's and Acme's March loans can now be paid | memo only, no posting | |
| 15 | 11 Apr | Acme uploads its GST invoice for March | gst_input 1,125 | gst_input_pending_invoice 1,125 |
| 16 | 12 Apr | `paid` + `recovered` Ravi: one payout line with items +₹25,000 (March loans) and −₹16,000 (L-1001). The clawback is from the closed year, so it can't reduce this year's TDS: TDS is 2% of the full ₹25,000 = ₹500, and the ₹16,000 is recovered in full (the year-end fallback in A-10) | payee_payable:Ravi 25,000 | recovery_receivable:Ravi 16,000; tds_payable 500; bank 8,500 |
| 17 | 12 Apr | `paid` + `recovered` Acme: items +₹7,375 (March) and −₹4,720 (L-1001). TDS 2% of the ₹6,250 commission = ₹125 | payee_payable:Acme 7,375 | recovery_receivable:Acme 4,720; tds_payable 125; bank 2,530 |

Each row sums to zero. Where it ends:
- **Ravi:** payable ₹0, recovery ₹0. Cash received ₹15,680 + ₹8,500 = ₹24,180, plus TDS ₹320 + ₹500 = ₹820, makes
  ₹25,000, his true earnings. The ₹320 deducted in FY 2026-27 stays as it was.
- **Acme:** payable ₹0, recovery ₹0. Cash received ₹4,640 + ₹2,530 = ₹7,170, plus TDS ₹80 + ₹125 = ₹205, makes
  ₹7,375: its March commission of ₹6,250 plus ₹1,125 GST. Whether a GST part is taken back before Acme's own credit
  note arrives is to be consulted with the CA (A-18).
- **Lender A:** receivable ₹0. The credit note was settled by netting it inside the March statement (rows 12–13).
  `tds_receivable:LenderA` holds ₹2,500: ₹500 from FY 2026-27 and ₹2,000 from FY 2027-28. Finance matches each
  year's amount against the lender's TDS certificates every quarter.
- **Orenda:** revenue and expense for L-1001 both return to zero, and the ₹5,000 margin is gone with the
  foreclosure.

**If Acme were paid `org_only`** (Orenda pays the organisation, and Acme pays Ravi itself), the same loan has one
payee: Acme is owed the whole 2% = ₹20,000 + ₹3,600 GST from 12 Jan, is paid ₹20,000 + ₹3,600 − ₹400 TDS = ₹23,200
on 12 Feb, owes back ₹23,600 after the clawback, and on 12 Apr gets its March organisation total of ₹31,250 +
₹5,625 GST, less ₹625 TDS and the ₹23,600 recovery: ₹12,650.

**Three other paths:**
- **If the clawback and the next payout had been in the same financial year** (for example, a foreclosure on 20 Feb
  netted in the March payout), netting would reduce TDS: taxable commission ₹25,000 − ₹16,000 = ₹9,000, TDS ₹180,
  and Ravi gets ₹8,820. Cash ₹15,680 + ₹8,820 plus TDS ₹320 + ₹180 again makes ₹25,000, and his TDS is exactly 2% of
  it.
- **If Ravi had nothing to net against for 2 payout cycles,** the debt moves to Acme as **two** events: a
  `recovery_transferred_out` on Ravi (Cr recovery_receivable:Ravi 16,000) and a `recovery_transferred_in` on Acme
  (Dr recovery_receivable:Acme 16,000), in one journal entry. Each event carries its own payee, so neither balance is
  misreported. Acme is liable for its sub-agents (A-09). TDS already deposited for Ravi stays as it is (the fallback
  in A-10).
- **If the foreclosure had come before payout,** whether or not the lender had paid yet, nothing was transferred,
  so the clawback reverses the amount owed from row 1: Dr payee_payable, Cr commission_expense.

Row 4 posts nothing on purpose: the commission has been owed since disbursal (row 1); the lender's payment only
makes it payable (A-02). TDS is deducted when it's transferred (A-10).

## 2.7 The payout summary

Finance reads `application_payout_summary`, **one row per loan (application-lender) per payee**, so a corrected
disbursal version adds to the same row. It's a table, not a live view. The
money module updates it in the same transaction as every payout event, so reads stay fast at any volume and it can
never drift from the events. It can be rebuilt from the events at any time with this query:

```sql
-- tds_paise is set only on 'paid' and 'recovered' events, and gst_paise only on
-- 'released' and 'clawback' events (CHECK constraints), so no amount is counted twice.
with ev as (
  select application_lender_id, party, organisation_id, agent_id,
    sum(amount_paise) filter (where event_type in ('accrued', 'slab_adjusted')) as owed_since_disbursal_paise,
    sum(amount_paise) filter (where event_type = 'released')                    as released_commission_paise,
    sum(gst_paise)    filter (where event_type = 'released')                    as released_gst_paise,
    sum(amount_paise) filter (where event_type = 'paid')                        as paid_commission_paise,
    sum(tds_paise)    filter (where event_type in ('paid', 'recovered'))        as tds_paise,
    sum(amount_paise) filter (where event_type = 'clawback')                    as clawed_back_commission_paise,
    sum(gst_paise)    filter (where event_type = 'clawback')                    as clawed_back_gst_paise,
    sum(amount_paise) filter (where event_type in ('recovered',
                       'recovery_transferred_out', 'recovery_transferred_in'))  as recovery_movement_paise
  from payout_event
  where party <> 'lender'
  group by application_lender_id, party, organisation_id, agent_id
),
bal as (  -- balances from the ledger: postings are tagged with their event, and each event has one payee
  select e.application_lender_id, e.party, e.organisation_id, e.agent_id,
    -sum(p.amount_paise) filter (where a.account_type = 'payee_payable')       as owed_to_payee_paise,
     sum(p.amount_paise) filter (where a.account_type = 'recovery_receivable') as owed_by_payee_paise
  from payout_event e
  join posting p        on p.payout_event_id = e.id
  join ledger_account a on a.id = p.ledger_account_id
  where e.party <> 'lender'
  group by e.application_lender_id, e.party, e.organisation_id, e.agent_id
)
select ev.*,
  coalesce(bal.owed_to_payee_paise, 0) as owed_to_payee_paise,
  coalesce(bal.owed_by_payee_paise, 0) as owed_by_payee_paise,
  exists (select 1 from payout_event l
          where l.application_lender_id = ev.application_lender_id
            and l.party = 'lender' and l.event_type = 'lender_received') as lender_paid
from ev
left join bal
  on  bal.application_lender_id = ev.application_lender_id and bal.party = ev.party
  and bal.organisation_id = ev.organisation_id          -- never null (organisation of one)
  and bal.agent_id is not distinct from ev.agent_id;    -- null when the payee is the organisation
```

Balances (what Orenda owes a payee, what a payee owes Orenda) come from the ledger postings tagged with each event,
so the summary can never disagree with the books. Every event has exactly one payee, so the postings never mix two
payees. Amounts are signed deltas, so a slab
adjustment or a correction simply adds to the sum, and no row is ever filtered out as "superseded".
