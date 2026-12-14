# 9. Observability and running it

> **Proposal.** This section is my proposal, not something agreed with Orenda yet. The thresholds are starting
> points, to be tuned in the shadow cycle and the pilot.

The aim: a small team can run this without the lead watching. Every alert says what broke and where to look first,
and every money problem shows up before an agent or a lender notices it.

## 9.1 Signals

| Signal | What we collect | Where |
|---|---|---|
| **Traces** | OpenTelemetry on the API and every Kafka consumer. Each span carries `application_lender_id`, the payee ID and the idempotency key, so one loan can be followed from webhook to bank file. Never personal data | X-Ray, ap-south-1 |
| **Logs** | Structured JSON from the redacting logger; record IDs only. 180 days kept in India (A-31) | CloudWatch Logs |
| **Metrics** | Request rate, errors and latency per route; consumer lag per topic; outbox age; the money counts below | CloudWatch metrics |
| **Money checks** | Scheduled jobs that compare the books with reality: trial balance, bank-to-ledger, open exceptions | Postgres, results to CloudWatch |

Metric labels stay low-cardinality (route, topic, lender, never agent or customer), so the bill stays near the
≈ $120 a month in [06-cost](06-cost.md).

## 9.2 The alerts that matter

| # | Alert | Fires when | Why it matters | First check |
|---|---|---|---|---|
| 1 | **Outbox lag** | Oldest unpublished outbox row older than 2 minutes | Nothing slow or external is happening: no lender calls, no notifications | Relay health; Kafka broker status |
| 2 | **Dead-letter message** | Any message lands in a dead-letter topic | One loan's processing has stopped | The message's error in the ops console; fix, then replay |
| 3 | **Consumer lag** | A consumer group more than 5 minutes behind | Statuses, payouts or recon are falling behind | Worker count and errors on that topic |
| 4 | **Trial balance not zero** | The daily ledger check finds any account set that doesn't sum to zero | The books are wrong. Stop payout batches until found | The journal entries posted since the last good check |
| 5 | **Bank-to-ledger mismatch** | The daily comparison of the bank statement and the `bank` account differs | Money moved that the ledger doesn't know about, or the reverse | Unmatched UTRs and receipts for that day |
| 6 | **Unknown bank outcome** | A `payout_attempt` stays `unknown` for more than 1 hour | A payee may be paid twice or not at all | Look up the transfer with the bank by its reference; never retry first |
| 7 | **Recon exceptions ageing** | An exception open for more than 3 business days | Agents are waiting for money that is held | The finance queue; chase the lender or resolve |
| 8 | **Webhook signature failures** | More than 5 from one lender in 10 minutes | A lender changed its key, or someone is probing | The lender's key rotation; the WAF logs |
| 9 | **Missed scheduler period** | The scheduler's catch-up fires a period it should already have run | Month close, TAT checks or payout runs ran late | Scheduler leader logs; why both replicas were down |
| 10 | **API errors or latency** | 5xx above 1%, or p95 above 1 second, for 5 minutes | Agents and ops are blocked | The slowest route's traces; the database's top queries |

Missed TATs are not engineering alerts: they go to the ops queue, one alert per breach (flow 3.0).

**Severity:** alerts 4, 5 and 6 are about money and page the on-call engineer and the lead at once. The rest page the
on-call engineer in working hours and open a ticket out of hours, unless they last more than an hour.

## 9.3 Dashboards

| Dashboard | For | Shows |
|---|---|---|
| **Service health** | Engineers | Rate, errors and latency per route; consumer lag; outbox age; database load |
| **Money pipeline** | Lead, finance | Loans expected → released → paid today; held loans and why; exceptions by age; payout batches and their bank outcomes |
| **Lenders** | Ops, E3 | Webhooks per lender, failures, status-mapping misses, lenders that went quiet |

Built in the app on reporting views in release 1 (no BI tool, see [04-decisions](04-decisions.md)).

## 9.4 Who responds, and how

- **On-call rotates weekly** among the four engineers. The lead is the escalation for anything about money or
  security, and for anything the on-call engineer can't resolve in an hour.
- **Every alert links to a runbook** in the repo (`docs/runbooks/<alert>.md`): what it means, the first three checks,
  how to make it safe (for example, pause payout batches), and who to tell.
- **After an incident:** a short, blameless write-up within two working days. If code was the cause, it becomes a
  `MISTAKES.md` entry and, where a pattern can catch it, a Semgrep rule or a test (Part 2).
- **Drills:** the DR restore in ap-south-2 is drilled before the pilot and every quarter after; a dead-letter replay
  and an "unknown bank outcome" lookup are practised once by every engineer in their first on-call week.

## 9.5 What is built when

| When | What |
|---|---|
| M1 | Tracing and structured logs on the API from day one; alerts 1, 2, 3 and 10 |
| M2 | The money checks (alerts 4 to 7) with the money slice; the money pipeline dashboard |
| M3 | Alerts 8 and 9, runbooks for every alert, the on-call rotation during the shadow cycle |
| M4 | The DR drill, the load test at month-end volume, and tuning the thresholds before the pilot |
