# Orenda take-home: a loan marketplace for DSAs, with a commission ledger

**[View the interactive overview →](https://orenda-takehome.omkaragrawal.dev)**: the system map, one loan traced
end to end, every document and the deck, in one place.

**Today:** about 3,000 agents (DSAs) send borrowers' applications to 25 lenders by email and WhatsApp, and chase
status by phone. Commission payouts take months, and nobody can reconcile them.

**This design:** one platform where agents apply to up to 5 lenders at once and see one timeline per lender.
Finance can explain every rupee, from the lender's payment down to the agent's bank account.

A 10-minute read. Detail is in [`docs/`](docs/), and each Part 1 item of the brief has its own file
([map below](#how-to-read-this-repo)).

## The decisions that shape everything

1. **Agents are paid only after the lender has paid Orenda for that loan.** Matched loans are paid even when other
   loans in the same statement are disputed ([A-02](docs/assumptions.md)).
2. **Commission is calculated on Net Disbursed**, at a rate per lender + product + journey. Agent rates are a
   default with overrides per organisation or agent. Slabs are supported, but off today ([A-03 to A-05](docs/assumptions.md)).
3. **Every money event is a new row that's never edited,** and each one posts a balanced double-entry journal in
   paise. Finance reads a summary built from those rows ([02-database](docs/part-1/02-database.md)).
4. **TDS is worked out on the amount actually transferred,** after clawbacks are netted off ([A-10](docs/assumptions.md)).
5. **Each organisation chooses** whether Orenda pays only the organisation, or the organisation and each sub-agent
   separately.
6. **Every reconciliation difference goes to a person,** even 1 paisa. Differences of ₹1 or less are approved as a
   batch.
7. **One modular application (TypeScript on Node.js) on PostgreSQL,** with queues for anything slow or external.
   All data stays in India (AWS Mumbai, DR in Hyderabad).

Every assumption is listed, with who should confirm it, in [docs/assumptions.md](docs/assumptions.md).

## Architecture in one picture

```mermaid
flowchart LR
    U[Agents, orgs, ops, product, finance, CXO] --> WEB[Next.js web app]
    B[Borrower] --> CP[Consent page]
    WEB --> API[API: AdonisJS modular monolith]
    CP --> API
    API --> PG[(PostgreSQL: data, ledger, outbox)]
    PG -.-> Q[[Kafka topics]]
    Q -.-> W[Workers: lenders, notifications, payouts, recon]
    Q -.-> PRS[Statement parser: Python]
    W <-.-> L[25 lenders: API or ops-updated]
    W -.-> X[KYC, WhatsApp/SMS, bank]
    W --> PG
    PRS --> PG
```

Solid lines: the caller waits. Dashed lines: through a queue. More in [01-architecture](docs/part-1/01-architecture.md).

## One loan, end to end

L-1001: a personal loan from Lender A, sold by Ravi, a sub-agent of Acme Associates. Acme is paid "separately", so
Orenda pays Ravi and Acme each their own share. Example rates: TDS 2%, GST 18%.

| When | What happens | Money |
| --- | --- | --- |
| 12 Jan | Disbursed: ₹11,00,000, **Net Disbursed ₹10,00,000**. The DISBURSED webhook arrives twice and a late "approved" follows: the first DISBURSED is applied, the duplicate is dropped and the late "approved" is ignored ([flow 3.1](docs/part-1/03-key-flows.md#31-a-webhook-arrives-twice-and-out-of-order)) | Owed from today: Ravi ₹16,000 (1.6%), Acme ₹4,000 (0.4%) + GST; Orenda will invoice ₹25,000 (2.5%) |
| 31 Jan | Orenda invoices Lender A | ₹25,000 + ₹4,500 GST |
| 10 Feb | Lender A's statement matches on ARN, and the bank receipt matches. Another loan, L-1002, is short ₹1,125, so only that loan is held ([flow 3.4](docs/part-1/03-key-flows.md#34-a-lender-statement-that-doesnt-match-our-records)) | L-1001 can now be paid |
| 12 Feb | Payout batch, approved by a second person | Ravi ₹16,000 − ₹320 TDS = **₹15,680**; Acme ₹4,000 + ₹720 GST − ₹80 TDS = **₹4,640** |
| 20 Mar | Foreclosed on day 67, inside the 90-day window: clawback ([flow 3.3](docs/part-1/03-key-flows.md#33-clawback-after-the-agent-has-been-paid)) | Credit note to Lender A; ₹16,000 to recover from Ravi, ₹4,720 from Acme |
| 12 Apr | Ravi earns ₹25,000 on other loans, and the ₹16,000 is recovered from this transfer. The financial year ended on 31 Mar, so the year-end fallback applies (A-10) | TDS 2% of the full ₹25,000 = ₹500; ₹25,000 − ₹500 − ₹16,000 = bank transfer **₹8,500** |

**Check:** Ravi received ₹15,680 + ₹8,500 = ₹24,180 in cash, plus ₹320 + ₹500 = ₹820 TDS, which adds up to his true
earnings of ₹25,000. Within one financial year, netting would instead tax only the ₹9,000 left (TDS ₹180, transfer
₹8,820). Every step is a payout event, and every movement of money is a balanced journal entry, listed in
[02-database §2.6](docs/part-1/02-database.md#26-worked-loan-l-1001-in-the-ledger). Months later, finance can trace
any payout back to the rule version, the lender's statement line and the original webhook
([§2.5](docs/part-1/02-database.md#25-explaining-a-payout-months-later)).

## Release 1 (4 months, lead + 4 engineers)

- **M1:** applications move off email and WhatsApp for all 25 lenders, because ops can update any lender by hand.
- **M2:** live tracking and the first API lenders. By 12 Mar, the whole money path works end to end on test data.
- **M3:** a shadow statement cycle from mid-March, checked line by line against the CA's current sheet.
- **End of April:** a controlled pilot with 2–3 organisations on live payouts.

Owners, a Gantt chart, what's left out and the risks: [07-build-plan](docs/part-1/07-build-plan.md).

## How to read this repo

| Brief item | File |
| --- | --- |
| 1. Architecture, sync vs async, outside systems | [docs/part-1/01-architecture.md](docs/part-1/01-architecture.md) |
| 2. Database design, explaining a payout later | [docs/part-1/02-database.md](docs/part-1/02-database.md) |
| 3. Key flows (webhook, slab, clawback, statement mismatch) | [docs/part-1/03-key-flows.md](docs/part-1/03-key-flows.md) |
| 4. What I evaluated | [docs/part-1/04-decisions.md](docs/part-1/04-decisions.md) |
| 5. Tech stack | [docs/part-1/05-tech-stack.md](docs/part-1/05-tech-stack.md) |
| 6. Cost | [docs/part-1/06-cost.md](docs/part-1/06-cost.md) |
| 7. Build plan | [docs/part-1/07-build-plan.md](docs/part-1/07-build-plan.md) |
| 8. Security and compliance | [docs/part-1/08-security-compliance.md](docs/part-1/08-security-compliance.md) |
| Observability and running it (my proposal) | [docs/part-1/09-observability.md](docs/part-1/09-observability.md) |
| Part 2: AI review on every PR | [docs/part-2/ai-review-setup.md](docs/part-2/ai-review-setup.md); the config itself in [part-2-config/](part-2-config/) |
| Assumptions | [docs/assumptions.md](docs/assumptions.md) |
| Where and how AI was used | [docs/ai-usage.md](docs/ai-usage.md) |
| The interactive overview site (source) | [site/](site/) |

All names of lenders, agencies and agents in this repo are fictional.

*Prepared for Orenda Finserv's hiring panel.*
