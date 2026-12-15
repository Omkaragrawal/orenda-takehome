---
marp: true
theme: default
paginate: true
size: 16:9
title: Orenda take-home — loan marketplace with a commission ledger
style: |
  section { font-size: 24px; padding: 48px 60px; }
  h1 { font-size: 40px; color: #1a3d6d; }
  h2 { font-size: 32px; color: #1a3d6d; margin-bottom: 12px; }
  table { font-size: 20px; }
  th { background: #e8eef7; }
  .small { font-size: 18px; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; }
  section.lead h1 { font-size: 46px; }
  img[alt~="center"] { display: block; margin: 0 auto; }
---

<!-- _class: lead -->
<!-- _paginate: false -->

# A loan marketplace for DSAs, with a commission ledger

Orenda Finserv · Lead Software Engineer take-home

Omkar Agrawal · 14 Dec 2026

Repo: `github.com/Omkaragrawal/orenda-takehome`

<!--
Talk track (~1 min): What I'll cover in 25 minutes. The platform design (Part 1), one loan traced end to end, the build plan, and the AI review setup (Part 2). Everything is in the repo. The README is a 10-minute read, and each brief item has its own file. Leave about 35 minutes for questions.
-->

---

## The problem, and what the platform changes

<div class="cols">
<div>

**Today**
- 3,000 agents send applications to 25 lenders by **email and WhatsApp**
- Status is chased **by phone**
- Commission payouts take **months**
- Nobody can **reconcile** what a lender paid against what agents got

</div>
<div>

**With the platform**
- Apply to **up to 5 lenders** at once, one **timeline per lender**
- Every status change reaches the agent; ops is alerted on missed TATs
- Agents are paid **as soon as the lender pays** for their loan
- Finance can trace **every rupee**, lender payment to agent bank account

</div>
</div>

<br>

**Scale:** 20k applications and 4k disbursals a month today; 15k agents (×5) in 18 months.

<!--
Talk track (~1.5 min): The pain is not technology, it's trust in money. The design centres on making every payout explainable. Volumes are small for a database (thousands a month), so correctness and auditability matter far more than throughput. That shapes almost every decision.
-->

---

## Decisions that shape everything

1. **Agents are paid only after the lender pays Orenda for that loan.** Matched loans are paid, and only disputed ones wait.
2. **Commission is on Net Disbursed**, rate per lender + product + journey. Agent rates are a default plus overrides. Slabs are supported, but off today.
3. **Every money event is an append-only row** that posts a balanced double-entry journal in **paise**.
4. **TDS on the amount actually transferred**, after clawbacks are netted.
5. **Each organisation chooses** whether Orenda pays only the org, or the org and each sub-agent.
6. **Every reconciliation difference goes to a person**, even 1 paisa. Differences of ₹1 or less are batch-approved.
7. **One AdonisJS modular monolith on PostgreSQL**, with Kafka for anything slow. All data stays in India.

<span class="small">Every assumption has an ID and an owner who confirms it: `docs/assumptions.md`</span>

<!--
Talk track (~2 min): These seven calls drive the rest. Two worth highlighting. One: payout after the lender pays. Orenda never advances money, so a clawback before payout costs nothing. I first considered early payout, and rejected it because of the credit exposure. Two: append-only events plus a ledger. A row that gets updated loses history. Part payments, clawbacks and recoveries over months would all overwrite something.
-->

---

## Architecture

![w:1150 center](assets/architecture.svg)

<span class="small">Solid lines: the caller waits. Dashed lines: through Kafka. Webhooks are stored and acknowledged synchronously, and processed asynchronously. ECS on EC2, RDS Multi-AZ, all in ap-south-1, with DR in ap-south-2.</span>

<!--
Talk track (~2 min): One deployable codebase. The API and the workers share code, and a small Python service parses statements and masks Aadhaar. The rule: a request waits only for our own database. Anything that touches another company's system goes through Kafka via a transactional outbox, so "saved" and "published" can't disagree. Kafka is keyed by application-lender, so one loan's events stay in order. Non-API lenders: ops updates them in the console, and it lands in the same raw-event path as a webhook.
-->

---

## High-level design

![bg right:52% contain](../docs/part-1/hld.svg)

<div class="small">

- **Users** come in through one door: WAF + load balancer.
- **Synchronous tier:** Next.js agent app, back-office consoles, the AdonisJS API (modular monolith) and the scheduler. A request waits only for our own database.
- **Data:** PostgreSQL holds the ledger, payout events, outbox and row-level security; S3 holds documents, statements and the locked audit copy.
- **Asynchronous tier:** the outbox feeds Kafka (3 brokers), which feeds the workers, the statement parser and the document worker.
- **Outside:** lenders, the bank, KYC, WhatsApp and email, SMS, staff sign-in. Backups copy to Hyderabad.

Solid arrows: the caller waits. Dashed: through Kafka.

</div>

<!--
Talk track (~1.5 min): The whole system on one page, top to bottom. People come in through the WAF. Anything a user waits for touches only our database. Everything slow or external goes out through the outbox and Kafka, and the workers call the lenders, the bank, KYC and messaging. The next slides zoom into the data model and the four flows.
-->

---

## Data model: the tables that hold the money

![w:1150 center](assets/data-model.svg)

<!--
Talk track (~2 min): The full ER is in docs/part-1/02-database.md. Key points:
- application_lender is one row per application per lender: ARN, status, timeline, TAT.
- disbursal is the loan the lender actually paid out, the commission base, and versioned.
- payout_event is the append-only money history, pointing at the exact rule versions.
- journal_entry and posting are the double-entry ledger; every entry sums to zero.
- receipt_allocation proves which bank rupees paid which loan, and that's the release gate.
- payout_line_item shows which loans and recoveries a transfer covered.
-->

---

## Explaining a payout months later

*"Why did Ravi get ₹15,680 on 12 Feb?"* is a chain of joins, not a search:

![h:400 center](assets/explain-payout.svg)

<span class="small">A rule changed later doesn't change the answer, because events point to the rule **version** that was in force.</span>

<!--
Talk track (~1.5 min): This is the brief's "explain a payout months later". Every link is stored. The payout line is frozen with the bank account version, the line item points to the release event, the event points to both rule versions and the disbursal, and the disbursal to the statement line, the bank receipt and the original webhook payload.
-->

---

## Flow 1 · A webhook twice and out of order

![h:390 center](assets/webhook.svg)

<span class="small">**Store first, then answer** (raw event + outbox before the 200) · **duplicates dropped** by UNIQUE(lender, event id) · **order from a transition table**, not timestamps: DISBURSED → APPROVED is ignored but kept on the timeline · **allowed backwards:** CANCELLED or FORECLOSED within 90 days starts a clawback · applying is **one transaction**.</span>

<!--
Talk track (~2 min): Lender clocks and retries are unreliable, so "newest timestamp wins" is wrong. The transition table encodes what's allowed. Skipping forward is fine; going backwards is ignored except for the explicit clawback transitions. A replay is safe because the raw event is marked processed in the same transaction as its effects.
-->

---

## Flow 2 · An organisation crosses a slab late in the month

Illustrative rule (rates are flat today): Acme gets 2% up to ₹1 crore a month, and **2.2% on every loan that month** above it. On 28 Jan Acme crosses ₹1 crore.

| Step | What happens |
|---|---|
| Lock | `agent_slab_state` row for (rule, Acme, January) |
| For each January loan | target = Net Disbursed × 2.2%; booked = everything already expected; post **target − booked** |
| L-1001 | Org total ₹20,000 → ₹22,000. Ravi's own 1.6% is unchanged, so Acme's share goes **₹4,000 → ₹6,000** |
| Why it's easy | Payout happens after the lender pays, so on 28 Jan **nothing has been paid yet**; only the amounts owed move |

<span class="small">Safe to retry (idempotency key per loan, beneficiary, month, rule version, reprice count). A cancellation before month close can take Acme back under ₹1 crore: the same job re-tiers **down**. IST months, final at month close. Lender and sub-agent slabs use the same job.</span>

<!--
Talk track (~2 min): The trap here is adding a blind "+0.2%" adjustment, which double-books on retries or races. Computing target minus booked, under one lock per beneficiary and month, is correct whether it runs once, twice, or crosses two slabs.
-->

---

## Flow 3 · Clawback after the agent was paid

L-1001: ₹10,00,000 net, foreclosed on **day 67**. Ravi was paid ₹16,000 − ₹320 TDS = ₹15,680 in February.

| When | What happens | Money |
|---|---|---|
| 20 Mar | Clawback, credit note to Lender A | Ravi owes **₹16,000**, Acme owes ₹4,720 |
| 10 Apr | Lender A's March statement nets −₹29,500 | Matched to the credit note |
| 12 Apr | Ravi earns ₹25,000 on March loans. A new financial year began on 1 Apr, so the year-end fallback applies | TDS ₹500 on the full ₹25,000; ₹16,000 recovered in full; **₹8,500 transferred** |

**Check:** cash ₹15,680 + ₹8,500 = ₹24,180, plus TDS ₹320 + ₹500 = ₹820, **adds up to his true ₹25,000**. Within one year, netting would give ₹9,000 due, TDS ₹180, ₹8,820.

<span class="small">Not yet paid: just cancel. Nothing to net for 2 cycles: the organisation owes it. Every step is a new event; nothing paid is ever edited.</span>

<!--
Talk track (~2 min): Within one financial year, netting inside the next transfer and taxing the net keeps TDS equal to the configured percentage of what the agent truly earned. This example crosses 31 March, so it shows the fallback: TDS from the closed year stays as it was, the new commission is taxed in full, and the recovery is taken in full. Cash plus TDS still adds up to his true earnings. Tax rules are configurable; the CA confirms them (assumption A-10).
-->

---

## Flow 4 · A lender statement that doesn't match

![w:1150 center](assets/recon.svg)

| ARN | Expected | Statement | Result |
|---|---|---|---|
| LA-778201 (L-1001) | ₹25,000 + GST − ₹500 lender TDS | Same | Matched and funded: payees released |
| LA-778940 (L-1002) | ₹11,250 (2.5%) | ₹10,125 (2.25%) | **rate_mismatch ₹1,125**: held, sent to finance |

<span class="small">Three-way: our records, the statement, and the bank. Expected cash is commission + GST − the lender's TDS. Classes: short, excess, rate, lender TDS, missing, unknown, credit-note, in transit. If finance accepts a shortfall, the lender rule decides: pass it to payees pro rata (default) or Orenda absorbs it.</span>

<!--
Talk track (~2 min): The release gate is cash, not the statement total. Each line has to be allocated from a real bank receipt. One disputed loan never blocks the other 179. Every difference goes to a person. The ≤ ₹1 batch keeps that humane. Above ₹1, a resolution needs two finance people.
-->

---

## How money moves

<div class="cols">
<div>

**Who gets paid**
- The org chooses **org only**, or **org + sub-agents separately**
- Agent rate: default per lender + product + journey, with an **override** per org or agent
- Rate changes: **maker + a different product checker**
- Payee still TBC: **held** until ops assigns

</div>
<div>

**Controls**
- Payout batch: **maker + checker** in finance
- Bank account frozen at approval; a change has a **48h cooling-off** and penny drop
- `paid` is posted only on **bank-confirmed settlement** (UTR imported); an unknown outcome is checked before any retry
- Daily trial balance and bank-to-ledger check

</div>
</div>

<!--
Talk track (~1.5 min): This answers "protect money flows". The model never pays money it hasn't received, never pays twice (an idempotency key per line item), and never pays to an account that changed without a cooling-off.
-->

---

## Build plan · first release in 4 months

![h:440 center](assets/gantt.svg)

<span class="small">**M1:** applications off email and WhatsApp for all 25 lenders (ops manual path). **Week 0:** bank file, DLT and WhatsApp onboarding started. **By 12 Mar:** the whole money path end to end on test data (bank file in R1, API later). **Mid-March:** a shadow cycle checked against the CA's sheet. **End of April:** pilot with 2–3 organisations on live payouts.</span>

<!--
Talk track (~2 min): Business value first. In month one, every lender works through the ops path, so we don't wait for lender APIs. Money is built in February, proven in shadow in March against the CA's existing sheet, and goes live in a controlled pilot. Left out of R1: all 25 lenders on API, auto-parsing every PDF, mailbox reading, a native app, automatic DR failover.
-->

---

## Security and DPDP

<div class="cols">
<div>

**Customers' data (DPDP)**
- Two OTP consents: **to Orenda**, then **per lender**
- Agents can't consent from their own phone (shared `mobile` table)
- Documents scanned and Aadhaar masked before sharing; **every version purged** after the window
- India-only (Mumbai, DR in Hyderabad); CERT-In 6h; logs kept 180 days

</div>
<div>

**Each organisation's data**
- PostgreSQL **row-level security**: a tenant policy AND a restrictive actor policy
- Context set per transaction (`SET LOCAL`), **fails closed**
- Composite foreign keys can't cross organisations
- CI tests: cross-tenant reads, pooled-connection reuse, exports

</div>
</div>

<!--
Talk track (~2 min): RLS is the second wall behind application checks. A missing WHERE clause can't leak another organisation's data. Policies are restrictive, so a sub-agent can't see colleagues' loans. Full matrix in 08-security-compliance.md.
-->

---

## Running it: observability and on-call

<div class="cols">
<div>

**Ten alerts, each with a runbook**
- Outbox lag > 2 min · dead-letter message · consumer lag > 5 min
- **Trial balance not zero** · **bank vs ledger differs** · **unknown bank outcome > 1 h** (money: pages the lead)
- Exceptions open > 3 business days · webhook signature failures · missed scheduler period
- API 5xx > 1% or p95 > 1 s

</div>
<div>

**Who responds**
- On-call rotates weekly among the four engineers; the lead is escalation for money and security
- One trace follows a loan from webhook to bank file, with IDs, never personal data
- Make it safe first (pause payout batches), then fix and replay; every consumer is idempotent
- A blameless write-up; a code cause becomes a `MISTAKES.md` entry and a check

</div>
</div>

<span class="small">My proposal (docs/part-1/09-observability.md): thresholds are starting points, tuned in the shadow cycle. DR restore in Hyderabad drilled before the pilot and every quarter.</span>

<!--
Talk track (~1.5 min): The lead can't watch every dashboard, so the system has to say when something is wrong. Three of the ten alerts are about money and page the lead straight away. Every alert has a runbook with the first checks, and every engineer practises a replay and a bank lookup in their first on-call week.
-->

---

## AI review on every pull request (Part 2)

| Area | Setup |
|---|---|
| **Tool** | Claude Code GitHub Action, with Claude on Bedrock through India in-region inference |
| **Context** | `AGENTS.md`, `REVIEW.md`, `MISTAKES.md` and the Part 1 docs; the rules load from the **base branch**, so a PR can't rewrite its own rules |
| **Blocks a merge** | Machine checks on every path: floats in money code, UPDATE/DELETE on the ledger, a tenant table without forced RLS, PII in logs, secrets. The AI blocks only on sensitive paths, for its `B-` rules |
| **Guardrails** | Read and comment only; OIDC, no stored keys; PR text treated as data; a script, not the AI's comments, decides the check; the review runs from main, so a PR can't change it |
| **Measuring** | Fix rate, false-block rate, `ai-missed` bugs, seeded-bug canary PRs, cost per PR |

<!--
Talk track (~2 min): The team writes most code with AI help, so the lead can't read every line. Deterministic gates block what can be checked mechanically; the AI reviewer applies the system-specific rules from Part 1 and may block only on money, migration and personal-data paths. Details in docs/part-2.
-->

---

## Risks and what's next

| Risk | Mitigation |
|---|---|
| Lenders slow to give API access | Ops manual path covers all 25 from month 1 |
| Finance doesn't trust the numbers | Shadow cycle against the CA's sheet, to the paisa |
| Statement formats vary | Per-lender templates + ops upload template |
| Tax rules differ from assumptions | Configurable rates; CA sign-off in M3 |
| Self-run Kafka needs upkeep | 3 brokers across 3 AZs, alarms, runbook; outbox rebuilds topics; provisioned MSK if upkeep grows |

**Next:** more API lenders, mailbox reading, slabs switched on per contract, LLM-assisted statement mapping (in India).

<!--
Talk track (~1 min): Close with the riskiest assumptions and how they're tested early. Then open for questions.
-->

---

<!-- _class: lead -->

# Appendix

---

## Appendix · Tech stack

| Layer | Pick | Considered |
|---|---|---|
| Backend | TypeScript, **AdonisJS 6 + Lucid** (workers in the same codebase) | Fastify + Kysely, NestJS |
| Web | Next.js | SPA + BFF |
| Statement parser, masking | Python (openpyxl, pdfplumber, in-region OCR) | Node libraries, LLM extraction |
| Database | RDS PostgreSQL Multi-AZ | Aurora, DynamoDB |
| Events | Kafka self-hosted on EC2 (3 brokers) + outbox | MSK Serverless, provisioned MSK, SQS |
| Compute | ECS on EC2 (Graviton) | Fargate, EKS, EC2 + PM2 |
| Auth | Own OTP (agents, customers), SSO for staff | Cognito, Keycloak |
| Files, IaC, CI | S3 (SSE-KMS, Object Lock for audit), Terraform, GitHub Actions | CDK |

---

## Appendix · Cost per month (estimates, ±30%, Dec 2026)

| | Today (3k agents) | 15k agents |
|---|---|---|
| Infrastructure (RDS, EC2, Kafka brokers, document worker, network, logs, DR, staging) | ≈ ₹1.45 lakh | ≈ ₹3.8 lakh |
| Vendors (WhatsApp, SMS, KYC, bank fees, AI review) | ≈ ₹1 lakh | ≈ ₹3.45 lakh |
| **Total** | **≈ ₹2.45 lakh** | **≈ ₹7.25 lakh** |

**Biggest drivers:** messaging grows with every status change; RDS sized for month-end; logs. Kafka is self-hosted: ≈ $250 a month against ≈ $680 for MSK Serverless.

---

## Appendix · Sync vs async

| Synchronous (user waits) | Asynchronous (Kafka) |
|---|---|
| Login (OTP / SSO), create application, upload documents | Scan and mask documents; send to each lender |
| Customer consent page | Map lender statuses to timelines |
| Webhook intake: verify, store, 200 | Notifications |
| Ops manual status entry | TAT checks and alerts |
| Create or approve a rate rule | Expected commission, slab repricing |
| Upload a statement | Parsing and reconciliation |
| Approve a payout batch | Bank transfers and settlement polling |

---

## Appendix · Who sees what

| Role | Sees | Changes |
|---|---|---|
| Agent / sub-agent | Own applications; own earnings if visible | Own applications |
| Org admin / manager | Their org / team | Agents, payout mode, sub-agent visibility |
| Ops | Agents, applications, timelines | KYC, manual status, payee for TBC, RM moves |
| Product | Lenders, products, journeys, rules | Rules (maker or checker) |
| Finance | Receivables, balances, statements | Exceptions, payout batches (maker or checker) |
| RM (senior agent) | Applications of every agent reporting to them, any org | Own and team applications (not create or delete for others); move an agent below them to another RM |
| CXO | Everything, read-only | Nothing |
| Tech / admin | Config and logs, no customer PII | Config; break-glass, time-boxed and logged |
