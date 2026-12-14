# 1. Architecture

**In one line:** one modular application (TypeScript on Node.js) over one PostgreSQL database, with queues for
everything slow or external, all in AWS Mumbai.

## 1.0 High-level design

![High-level design](hld.svg)

Solid arrows: the caller waits. Dashed arrows: asynchronous, through Kafka. Source: [hld.mmd](hld.mmd). The
sections below break this picture down.

## 1.1 Who uses it and what plugs in

```mermaid
flowchart LR
    subgraph People
        AG[Agents, sub-agents, RMs who are senior agents, org admins and org managers]
        BO[Customers: consent page only]
        OPS[Ops]
        PRD[Product]
        FIN[Finance]
        MGR[CXO]
        TECH[Tech and admin]
    end

    subgraph India["AWS ap-south-1 Mumbai (DR: ap-south-2 Hyderabad)"]
        P[Orenda platform]
    end

    subgraph Outside["Outside systems"]
        LAPI[About 12 lenders with API and webhooks]
        LMAN[About 13 lenders: portal, email or Excel]
        KYC[KYC provider: PAN, Aadhaar-based check, penny drop]
        MSG[WhatsApp, SMS, email]
        BANK[Bank: payouts and statements]
    end

    AG --> P
    BO --> P
    OPS --> P
    PRD --> P
    FIN --> P
    MGR --> P
    TECH --> P
    P <--> LAPI
    OPS -. updates by hand .-> LMAN
    P --> KYC
    P --> MSG
    P <--> BANK
```

Lenders have no portal on our side (see [04-decisions.md](04-decisions.md)).
- **API lenders** are called by adapters and send webhooks back.
- **Portal, email or Excel lenders** are handled by ops, who submit on the lender's portal and record each status in
  the ops console or upload a status sheet. Both paths end in the same raw-event table (flow 3.1).

## 1.2 What runs where

```mermaid
flowchart TB
    subgraph Clients
        WEB[Next.js agent and org app, admin-framework consoles for ops, product, finance and CXO]
        CON[Consent page: public, signed link, OTP]
    end

    subgraph Edge
        WAF[WAF + ALB]
        IDP[Orenda's identity provider: staff SSO]
    end

    subgraph App["ECS on EC2 (Auto Scaling group)"]
        API[API service: AdonisJS, modular monolith, incl. webhook intake and OTP login]
        WRK[Workers: same AdonisJS codebase, Kafka consumers]
        RLY[Outbox relay]
        SCH[Scheduler: AdonisJS, 2 replicas, one leader]
        PRS[Statement parser: Python]
        DOCW[Document worker: malware scan, Aadhaar masking]
    end

    subgraph Data
        subgraph PGS["RDS PostgreSQL Multi-AZ"]
            PG[(Tables, ledger)]
            OB[(Outbox table)]
        end
        S3[(S3: documents and statements, SSE-KMS; audit copy with Object Lock)]
    end

    subgraph Async
        KAF[[Kafka on EC2: 3 brokers, one per AZ, retry and dead-letter topics]]
    end

    LENDERS[Lender APIs]
    WEB --> WAF --> API
    CON --> WAF
    WEB -. staff login .-> IDP
    LENDERS -- webhooks --> WAF
    API --> PG
    API --> OB
    API --> S3
    OB -.-> RLY
    RLY -.-> KAF
    SCH -.-> OB
    KAF -.-> WRK
    KAF -.-> PRS
    KAF -.-> DOCW
    DOCW --> S3
    DOCW --> PG
    WRK --> PG
    PRS --> PG
    PRS --> S3
    WRK -.-> LENDERS
    WRK -.-> KYCX[KYC provider]
    WRK -.-> MSGX[WhatsApp, SMS, email notifications]
    API --> OTPX[SMS vendor for OTP, sync, with a backup vendor]
    WRK -.-> BANKX[Bank: signed payout file and UTR import in R1, API later, statements]
    BANKX -.-> WRK
```

Solid lines are synchronous: the caller waits for an answer. Webhooks are synchronous too: the lender waits for our
200. Dashed lines are work started from a Kafka topic. A worker's own call to a lender or the bank is still an HTTP
call, but nobody is waiting on it.

**Login, built in rather than bought:**
- **Agents and customers** use our own OTP. The OTP is hashed, expires quickly, and attempts are limited per mobile
  and per IP. AdonisJS auth issues the session token.
- **OTP is sent synchronously,** straight from the API to our DLT-registered SMS vendor, with a short timeout and a
  backup vendor. It never waits in Kafka behind month-end notification or reconciliation traffic, so logins and
  customer consents aren't slowed down by batch work.
- **Staff** sign in with SSO through Orenda's identity provider (OIDC). Roles and scopes live in our tables.

**Document intake:**
1. An upload goes straight to the documents bucket, with `scan_status = pending`.
2. The document worker scans it for malware and masks Aadhaar numbers, using in-region OCR (A-33).
3. It then marks the document `clean`.

Only clean, masked documents can be shared with a lender.

**Bank:** in R1, payouts go out as a signed bank file and the bank's UTRs are imported back. The bank's payout API
replaces the file later, on the same data model.
Settlement status and the bank statement come back to the payout and recon workers.

**Email-only lenders:** in R1 ops records their statuses in the console. Reading the shared mailbox automatically is
left for a later release.

**Deployables**, all Docker images run by ECS on an EC2 Auto Scaling group across two availability zones:
- `web`: Next.js.
- `api`: AdonisJS.
- `worker`: the same AdonisJS codebase, started as Kafka consumers through ace commands.
- `relay`: moves outbox rows to Kafka. It runs as two copies; each claims rows with `FOR UPDATE SKIP LOCKED`, so
  a row is never sent by both at once.
- `scheduler`: the same AdonisJS codebase, firing time-based jobs (see below).
- `parser`: Python, one job only, reading lender statements.
- `document worker`: Python as well (ClamAV malware scan and OCR-based Aadhaar masking). It shares the parser's
  image but runs as **its own ECS service on its own small Auto Scaling group**, so ClamAV's in-memory signature
  database (about 1.5 GB) and OCR's CPU bursts never compete with the API. It scales on Kafka consumer lag; uploads
  don't wait for it. OCR is an open-source engine inside the container: no per-page fee, and nothing leaves the VPC.

There is one repository, one database and one migration history.

**Kafka brokers** run outside ECS, on three Graviton EC2 instances, one per availability zone, in KRaft mode (no
ZooKeeper), with replication factor 3, at least 2 in-sync replicas, and encrypted EBS volumes.

**The async backbone:**
- **Outbox first.** A service writes its change and an `outbox` row in the **same transaction**. The relay then
  publishes outbox rows to Kafka topics.
- **Ordering:** messages are keyed by `application_lender_id` (or by payee for money jobs), so one loan's events
  stay in order within a partition.
- **Idempotent consumers:** every message carries a business key, so a message delivered twice does no harm.
- **Failures:** a failing message moves to a retry topic, then to a dead-letter topic, with a replay button in the
  ops console. Later messages for the same key wait behind a message in retry, so one loan's events stay in order.
- **Kafka is not the record.** The outbox in Postgres is, so topics can be rebuilt from it, including in the DR
  region.
- **Scheduled jobs** (TAT checks, month close, payout runs, purges) run from a small scheduler process in the same
  AdonisJS codebase. It runs as 2 replicas, and a PostgreSQL advisory lock lets only one of them fire jobs. Each
  firing writes an outbox row keyed by job and period, so a double fire after a failover does nothing. On start, and
  whenever the leader changes, it checks for periods that should have fired and fires any that are missing, under
  the same keys, so a period is never skipped.

## 1.3 Sync vs async

| Synchronous (user waits) | Asynchronous (Kafka) |
|---|---|
| Log in (OTP sent directly to the SMS vendor, or SSO), create an application, upload documents | Malware scan and Aadhaar masking; send the application to each lender |
| Customer consent page (OTP) | Map lender statuses, apply them to timelines |
| Webhook intake: verify, store raw, answer 200 | Notifications (WhatsApp, SMS, email) |
| Ops records a status by hand (stored raw, then queued) | TAT checks and alerts |
| Product creates or approves a rate rule | Expected commission on disbursal, slab repricing |
| Finance uploads a statement (file stored, then queued) | Statement parsing and reconciliation |
| Finance approves a payout batch | Bank transfers and payout status polling |
| All reads and reports | Clawbacks, document purges, audit log export |

The rule: a request waits only for our own database. Anything that calls another company's system, or that may take
more than a second, goes through Kafka. The one exception is the OTP text message, sent directly with a short
timeout and a backup vendor, because login and consent can't wait behind batch work.

## 1.4 Modules and the tables they own

The modules are folders in one codebase with enforced boundaries. Lint rules stop one module importing another's
internals, and a module writes only its own tables. Other modules call it through its public functions or react to
its events.

| Module | Owns | Main jobs |
|---|---|---|
| Identity and access | `mobile`, `app_user`, `otp`, `role`, `permission`, `user_role` | OTP login, staff SSO, roles, break-glass |
| Organisations and agents | `organisation`, `agent`, `agent_organisation_role`, `agent_manager_assignment`, `agent_hierarchy`, `kyc_check`, `bank_account` | Onboarding, KYC, upgrade to organisation, payout mode, bank changes, RM hierarchy |
| Customers and consent | `customer`, `consent`, `disclosure` | OTP consent, consent withdrawal, data requests |
| Applications | `application`, `document` | Create, upload, mask Aadhaar, purge |
| Lender integration | `lender`, `lender_product`, `lender_product_journey`, `application_lender`, `lender_event_raw`, `lender_status_map`, `lender_status_transition`, `status_event`, `document_request`, `disbursal` | Adapters, webhooks, ops entry, timelines, TAT |
| Commission rules | `lender_rate_rule`, `lender_rate_slab`, `agent_rate_rule`, `agent_rate_slab`, `lender_slab_state`, `agent_slab_state` | Rate setup with maker and checker, slab repricing |
| Money | `payout_event`, `application_payout_summary`, `ledger_account`, `journal_entry`, `posting`, `gst_document` | Expected, released, clawback and recovery events and their postings |
| Payouts | `payout_batch`, `payout_line`, `payout_line_item`, `payout_attempt` | Batches, TDS on the amount due after netting, bank transfer and settlement |
| Reconciliation | `statement`, `statement_line`, `bank_receipt`, `receipt_allocation`, `recon_match`, `recon_exception` | Parse, three-way match with cash allocation, exception queue |
| Reporting | views only | Agent earnings, finance balances, dashboards in the app |
| Platform | `outbox`, `audit_log` | Event publishing, audit chain |

## 1.5 Who uses what

| Stakeholder | Uses | Can see | Can change |
|---|---|---|---|
| Agent / sub-agent | Agent area of the web app | Own applications and timelines; own earnings if paid `separate`, or if the org turned visibility on | Own applications, documents |
| Organisation admin | Agent area plus org settings | Everything in their organisation | Agents in their org, payout mode, sub-agent visibility |
| Org-side manager | Agent area | The agents under them in their organisation | Applications of their team |
| Ops | Ops console | Agents, applications, timelines; documents only while a task needs them | KYC decisions, manual lender status, status sheets, payee assignment for `TBC`, moving an agent to a different RM |
| Product | Product console | Lenders, products, journeys, rules | Create a rule (maker) or approve another person's rule (checker) |
| Finance | Finance console | Lender receivables, payee balances, statements, exceptions | Upload statements, resolve exceptions, make or approve payout batches |
| RM (a senior agent) | Agent area plus a team view | Applications and timelines of every agent reporting to them, in any organisation; no earnings of others | Their own applications and their team's (view and update, not create or delete); moving an agent below them to a different RM |
| CXO | Dashboards | Everything, read-only, borrower data masked | Nothing |
| Tech and admin | Admin tools | Config and logs, no borrower personal data by default | Config; break-glass access is time-limited, needs a reason and is logged |
| Lender | No portal | — | Sends webhooks or receives API calls |

The full permission matrix and how it's enforced are in [08-security-compliance.md](08-security-compliance.md).

## 1.6 Why a modular monolith

- **Money needs transactions.** A commission, its journal entry and its outbox event commit together or not at
  all. With microservices that becomes a distributed transaction problem.
- **Five people, four months.** One deployable stack, one database and one migration history keep the team building
  features instead of plumbing.
- **The boundaries are still real.** Each module owns its tables and talks to others through functions and events.
  A module that needs to scale on its own (lender integration is the likely one) can be moved out later without a
  redesign.

More on each choice, and what was rejected, in [04-decisions.md](04-decisions.md).
