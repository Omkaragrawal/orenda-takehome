# 7. Build plan: first release in 4 months

**Team:** a lead plus 4 engineers. Start Mon 4 Jan 2027 (A-23). Release 1 is a **controlled pilot at the end of
April 2027**, followed by a phased rollout in May.

**Order of work:** business operations first. In month 1, the platform replaces email and WhatsApp for sending
applications and tracking them, for all 25 lenders, because ops can update any lender by hand. Money comes next.
It runs end to end by mid-March and runs in shadow for one statement cycle before any real payout.

**What makes 4 months realistic:**
- **The slowest external steps start in week 0**, before the team does (A-24): SMS template registration (DLT),
  WhatsApp provider onboarding, bank payout onboarding and lender sandbox requests.
- **Payouts go out as a signed bank file in R1,** with the bank's UTRs imported back. Bank payout API onboarding
  (legal, testing, IP allow-listing) often takes 6–8 weeks, so it isn't on the critical path. The file and the API
  use the same `payout_batch` and `payout_attempt` model, so switching later changes no money logic.
- **Back-office screens aren't hand-built.** The ops, product and finance consoles use an admin UI framework over the
  same API. Dashboards are built in the app on reporting views; a BI tool (Metabase) is recommended later. Bespoke web work is only the agent and
  organisation app.
- **The lead writes money code.** The lead pairs on the ledger and payout core, so the riskiest code has two
  people on it.

## 7.1 Who owns what

| Person | Owns |
|---|---|
| Lead | Architecture, infrastructure including the Kafka brokers, pairing on the ledger and payout core, security and DPDP controls, AI review setup, code reviews, finance sign-off, the pilot |
| E1 (Node) | Commission rules and approvals, payout events and ledger, clawback, TDS and GST, migrating open balances |
| E2 (Python + Node) | Statement parser, three-way reconciliation with cash allocation, exceptions, the shadow cycle, finance reports |
| E3 (Node) | Lender model, ops manual path, webhook intake, status mapping, lender API adapters, TAT and document requests, **the bank file and UTR import** |
| E4 (TypeScript, web) | Agent and organisation app: onboarding and KYC, applications, documents and consent, timelines, notifications, agent earnings. Back-office consoles on the admin framework. Dashboards |

## 7.2 Phases

| Month | Goal | What ships |
|---|---|---|
| **Week 0** (before 4 Jan) | Long-lead items started | DLT template registration, WhatsApp provider onboarding, bank payout file onboarding, lender sandbox and webhook spec requests (A-24) |
| **Week 1** | Inputs in hand | Sample statements and webhook specs from the pilot lenders; finance signs off sample ledger postings. Infra (including the Kafka brokers), CI and AI review running. |
| **M1 (Jan)** | Applications off email and WhatsApp | Login and roles, organisations and agents, KYC review by ops, lenders, products and journeys, applications with documents and customer consent, **ops manual submission and status entry for all 25 lenders**, a timeline per lender |
| **M2 (Feb)** | Tracking live; money slice built | Webhook intake and status mapping, the first 2–3 API lenders, agent notifications, TAT alerts, document requests. Rate rules with maker-checker, payout events and ledger, Excel statement parser, three-way recon with cash allocation, payout batches as a signed bank file with UTR import, clawback, TDS, GST documents and both payee modes. **Gate on 12 Mar: the full money path runs end to end on test data, including a bank file test.** |
| **M3 (Mar)** | Money proven in shadow | **Shadow cycle from mid-March:** the pilot lenders' February statements are reconciled and payouts are computed, but not sent. The results are compared line by line with the CA's current sheet. Also: back-office consoles, agent earnings views, 3 more API lenders. |
| **M4 (Apr)** | Pilot ready | Migration of existing agents, organisations and open balances (dry run, then a reconciled cut-over). PDF templates for the top lenders. Security review and pen test, a DR restore drill in ap-south-2, a month-end load test, dashboards. The last week of April is buffer. **Pilot: 2–3 organisations on live payouts at the end of April.** |

**Pilot exit criteria:**
- the shadow cycle matches the CA's sheet to the paisa, or every difference is explained;
- the ledger trial balance is zero;
- every tenant-isolation test passes;
- the DR restore drill has passed;
- finance has approved one live payout batch and the bank has confirmed every transfer in it (UTRs imported).

```mermaid
gantt
    title Release 1 plan (start 4 Jan 2027)
    dateFormat YYYY-MM-DD
    axisFormat %d %b

    section Milestones
    Applications off email and WhatsApp  :milestone, m1, 2027-01-29, 0d
    Money path end to end on test data   :milestone, m2, 2027-03-12, 0d
    Pilot on live payouts                :milestone, m3, 2027-04-30, 0d

    section Lead
    Architecture, infra, Kafka, CI, AI   :l1, 2027-01-04, 2w
    Pairs on ledger and payout core      :l2, 2027-01-18, 8w
    Security and DPDP controls           :l3, 2027-03-01, 4w
    Shadow cycle sign-off with finance   :l4, 2027-03-15, 4w
    Pen test, DR drill, pilot            :l5, 2027-04-05, 3w

    section E1
    Rate rules and approvals             :e11, 2027-01-18, 3w
    Payout events and ledger             :e12, 2027-02-01, 3w
    Clawback, TDS, GST, payee modes      :e14, 2027-02-15, 4w
    Migrate open balances                :e15, 2027-03-22, 4w

    section E2
    Statement parser, Excel              :e21, 2027-01-18, 3w
    Recon, cash allocation, exceptions   :e22, 2027-02-08, 4w
    Finance reports                      :e25, 2027-03-01, 2w
    Shadow cycle runs                    :e23, 2027-03-15, 4w
    PDF templates, top lenders           :e24, 2027-04-05, 3w

    section E3
    Lender model and ops manual path     :e31, 2027-01-04, 3w
    Webhook intake and status mapping    :e32, 2027-01-25, 2w
    Bank file and UTR import             :e36, 2027-02-08, 3w
    First 2-3 API lenders                :e33, 2027-02-15, 4w
    TAT and document requests            :e34, 2027-03-08, 2w
    3 more API lenders                   :e35, 2027-03-22, 5w

    section E4
    Web shell, onboarding and KYC        :e41, 2027-01-04, 3w
    Applications, documents, consent     :e42, 2027-01-18, 3w
    Timelines and notifications          :e43, 2027-02-08, 2w
    Back-office consoles, admin framework :e44, 2027-02-22, 3w
    Agent earnings, dashboards           :e45, 2027-03-15, 3w
    Pilot feedback and polish            :e46, 2027-04-05, 3w
```

## 7.3 Left out of release 1

| Left out | Instead, in R1 |
|---|---|
| All 25 lenders on API | 5–6 on API; the rest through the ops manual path, which works for everyone from M1 |
| Bank payout API | Signed bank file with UTR import; the API switches in later on the same data model |
| Hand-built back-office screens; a BI tool for dashboards | Admin UI framework for ops, product and finance; dashboards built in the app. Metabase, for staff only, is recommended later |
| Automatic parsing of every statement format | Excel for all lenders, PDF templates for the top lenders; ops keys in the rest with an upload template |
| Reading lender status emails automatically | Ops records them in the console |
| Slabs switched on | Supported in the rule model, and switched on per rule when a contract needs it |
| Early payout | Payout after the lender pays (A-02) |
| Native mobile app | Responsive web app |
| Borrower self-service portal | Consent page plus a grievance contact |
| Automatic DR failover | Backups replicate to Hyderabad; restore is drilled, failover is a runbook |
| LLM statement extraction, DPDP consent-manager integration | Later releases |

## 7.4 Main risks

| Risk | Mitigation | Owner |
|---|---|---|
| Lenders are slow to give API access | The ops manual path covers every lender from M1. APIs are an improvement, not a blocker. | E3 |
| Bank, DLT or WhatsApp onboarding takes weeks | Started in week 0; bank file instead of API in R1; SMS has a backup vendor | Lead, E3 |
| Statement formats vary more than expected | Per-lender templates, plus an ops upload template for the long tail | E2 |
| Finance doesn't trust the new numbers | Shadow cycle against the CA's sheet; every difference explained before go-live | Lead, E2 |
| Migration of existing balances is wrong | Dry runs; migrated balances reconciled to the paisa against the current sheet | E1 |
| Tax rules turn out different from the assumptions | Rates and the TDS trigger are configurable; CA sign-off in M3 (A-10, A-11, A-17) | E1 |
| One engineer becomes a bottleneck on money code | The lead pairs on the ledger; bank work moved to E3; no money change merges without a second reviewer | Lead |
| Self-run Kafka needs upkeep (upgrades, disks, a lost broker) | 3 brokers across 3 availability zones, replication factor 3; alarms on under-replicated partitions and disk; a runbook. The outbox is the record, so a lost cluster is rebuilt by replay. Provisioned MSK runs the same Kafka API if upkeep grows | Lead |
| An agent fakes customer consent with a second SIM | R1 keeps today's controls: one mobile on many customers is flagged, and ops calls back a sample every week. Considered for later: a device and IP match with the agent's session, lender feedback, a mobile-to-name check | Ops, lead |
| AI-written code with subtle bugs | AI review plus deterministic gates on every PR ([Part 2](../part-2/ai-review-setup.md)); AI speeds up typing, not bank testing or CA sign-off, so the plan doesn't count on it for those | Lead |
| DPDP full obligations from 13 May 2027, two weeks after the pilot | Consent, purge and breach handling built in from M1 (A-30) | Lead |
