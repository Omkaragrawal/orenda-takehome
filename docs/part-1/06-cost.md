# 6. Cost (AWS, monthly)

Estimates for sizing, not a quote. They use rounded list prices for ap-south-1 as of Dec 2026, and USD→INR at ₹85
(A-40). Expect ±30%. Before any commitment, recheck in the AWS pricing calculator.

## 6.1 Load

| | Today (3,000 agents) | At 15,000 agents |
|---|---|---|
| Applications / month | 20,000 | 100,000 |
| Submissions / month (A-21: 8k single + 12k × 2.5 lenders) | ~38,000 (56,000 at 4 lenders) | ~190,000 |
| Lender status events / month (~5 per application-lender) | ~190,000 | ~950,000 |
| Disbursals / month | 4,000 | 20,000 |
| Payout events / month (~8 per disbursal) | ~32,000 | ~160,000 |
| API requests | ~2/s average, ~10/s peak (5×, A-22) | ~10/s average, ~50/s peak |
| Payee transfers / month | ~2,500 | ~12,000 |
| Documents uploaded / month (~6 per application) | ~120,000 | ~600,000 |
| Documents held (pass-through, purged after ~30 days, A-33) | ~250 GB | ~1.3 TB |
| Database size after 1 year | ~20 GB | ~100 GB |

This is a small system for PostgreSQL. The load that matters is month-end, when statements, reconciliation and
payout batches arrive together.

## 6.2 Infrastructure

| Item | Today: sizing | Today: USD | 15k: sizing | 15k: USD |
|---|---|---|---|---|
| RDS PostgreSQL | db.m7g.large Multi-AZ | 280 | db.r7g.xlarge Multi-AZ + 1 read replica for reports | 1,050 |
| RDS storage + backups | 200 GB gp3 | 60 | 500 GB gp3 | 180 |
| ECS on EC2 | 3× m7g.large (2 vCPU, 8 GB) + disks | 220 | 6× m7g.xlarge | 780 |
| Document worker (ClamAV + OCR) | 2× m7g.large on their own Auto Scaling group (~10 s of OCR per document) | 130 | ~6× m7g.large | 400 |
| Kafka (self-hosted on EC2) | 3× m7g.large brokers, one per AZ, 200 GB gp3 each | 250 | 3× m7g.xlarge, 500 GB gp3 each | 520 |
| Load balancer | 1 ALB | 30 | 1 ALB, more traffic | 60 |
| NAT gateways + VPC endpoints | 2 NAT (one per AZ), endpoints for S3, KMS, ECR, logs | 170 | same, more traffic | 250 |
| S3 | documents, statements, audit copy | 15 | | 50 |
| CloudWatch + X-Ray | ~100 GB logs, metrics, alarms, traces | 120 | ~400 GB logs | 400 |
| KMS, Secrets Manager | | 25 | | 50 |
| WAF | 1 web ACL, ~10 rules | 25 | | 50 |
| GuardDuty, CloudTrail, Config | | 50 | | 120 |
| DR in ap-south-2 | snapshot copies, S3 replication | 50 | | 150 |
| Staging environment | smaller copy; Kafka runs in a container there | 280 | | 400 |
| **Infrastructure total** | | **≈ $1,700 (≈ ₹1.45 lakh)** | | **≈ $4,450 (≈ ₹3.8 lakh)** |

## 6.3 Pay-per-use vendors

| Item | Today | 15k |
|---|---|---|
| WhatsApp utility messages (status updates; ~₹0.16 each including BSP fee, as of Dec 2026) | ~200k msgs ≈ ₹32,000 | ~1M msgs ≈ ₹1.6 lakh |
| SMS (OTP and fallback, ~₹0.20 each) | ~80k ≈ ₹16,000 | ~400k ≈ ₹80,000 |
| KYC (PAN, Aadhaar-based check, penny drop; ~₹30 per new agent) | ~700 new agents ≈ ₹21,000 | ≈ ₹20,000 |
| Bank payout fees (~₹5 per transfer, varies by bank contract) | ~2,500 ≈ ₹12,500 | ~12,000 ≈ ₹60,000 |
| AI PR review on Bedrock (Part 2) | ≈ ₹20,000 | ≈ ₹25,000 |
| **Vendor total** | **≈ ₹1 lakh ($1,200)** | **≈ ₹3.45 lakh ($4,050)** |

**All in:** about ₹2.45 lakh a month today, and about ₹7.25 lakh a month at 15,000 agents.

**Not cloud, but it matters:** the ops manual path for about 13 lenders, KYC review and the exception queue are
people's time. They shrink as more lenders move to API and as the parser covers more statement formats.

## 6.4 Biggest drivers and levers

1. **Messaging grows with every status change.** At 15k agents, WhatsApp plus SMS (₹2.4 lakh) is about two-thirds of the
   infrastructure bill (₹3.8 lakh). If agents get 2× the messages assumed here, messaging is the largest line. Levers:
   - send only the statuses agents care about, and roll the rest into a daily digest;
   - show in-app notifications first;
   - send WhatsApp messages while the agent's chat window is open, where utility messages cost less.
2. **The database.** Size it for month-end, not for the average, and move reports to a read replica before scaling up
   the primary.
3. **Logs.** Log structured events, not payloads. Borrower data is never logged anyway. Keep 180 days hot and archive
   the rest to S3 (A-31).
4. **NAT traffic.** VPC endpoints for S3 and the other AWS services keep most traffic off the NAT gateway.
5. **Kafka.** Self-hosted brokers cost about $250 a month, against about $680 for MSK Serverless, whose cluster-hour
   fee alone is about $560 before any message is sent. The real cost is the team's time on upgrades and broker
   health. If that grows, provisioned MSK runs the same Kafka API, so switching changes no application code.

Not included: people, the AWS support plan, taxes on these services.
