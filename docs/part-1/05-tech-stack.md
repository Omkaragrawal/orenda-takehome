# 5. Tech stack

The rule I used for libraries: performance first, then years of active maintenance, then how recent the last release
is. For infrastructure: managed services over self-run ones, because a team of five has little time to run them. The one
exception is Kafka, run on our own EC2 instances, because the managed options cost several times more at our volume
([04-decisions](04-decisions.md)).

| Layer | Pick | Why | Also considered |
|---|---|---|---|
| Language (backend) | TypeScript on Node.js (current LTS) | Team skill; one language across web, API and workers; strong typing for money types | Python (the team knows it too, but that means two backend stacks) |
| Workers | The same AdonisJS codebase, started as Kafka consumer processes through ace commands | Shares models, validation and the transaction helper with the API | A separate worker framework |
| API framework | AdonisJS 6 | Built in: auth, validation (VineJS), authorisation policies (Bouncer), migrations, a test runner (Japa) and a CLI (ace). That saves weeks of setup on a 4-month plan. Strong conventions also keep AI-written code consistent ([Part 2](../part-2/ai-review-setup.md)). | Fastify + Kysely (faster on raw throughput, but at ~50 requests/s peak speed doesn't separate them, and every piece AdonisJS includes would have to be assembled by hand); NestJS; Express |
| Database access | Lucid (AdonisJS's ORM) | Managed transactions with raw SQL inside them, which is how each transaction sets the tenant for row-level security. Rule: money and ledger code uses the query builder or raw SQL with `bigint`, never model hooks, so nothing happens behind the reader's back. | Kysely, Drizzle, Prisma |
| Migrations | Lucid migrations, with raw SQL for RLS policies, triggers and constraint triggers | One tool for the whole schema. CI runs `node ace migration:run --dry-run` and passes the generated SQL to the migration linter (Squawk), so every change is checked as SQL | Plain SQL with node-pg-migrate |
| Money type | Integer paise in `bigint`, parsed to `bigint` in Node, never `number` arithmetic on rupees. Rates are percentages in `numeric(6,4)`; the money helper reads them as text, scales them to whole numbers (2.5000% → 25000) and does the multiplication with `bigint`, rounding half-up once | No rounding drift (today's sheet shows `0.005000000000000001`) | A decimal library (not needed: four fixed decimal places fit in `bigint` arithmetic) |
| Web | Next.js + TypeScript for the agent and organisation app; an admin UI framework (React-admin or Refine) over the same API for ops, product and finance; dashboards built in the app on reporting views (Metabase, for staff only, recommended later) | Bespoke UI only where agents see it | Hand-built screens for every role |
| Statement parser | Python with openpyxl and pdfplumber, per-lender templates | The best table extraction for Excel and text PDFs | Node Excel/PDF libraries (weaker on PDF tables); LLM extraction (later, in India only) |
| Database | Amazon RDS for PostgreSQL, Multi-AZ | Transactions for the ledger, RLS for tenants, managed backups, SQL for finance reports | Aurora (more cost at this size), DynamoDB (transactions are capped in size, and there's no SQL for joins or reconciliation reports) |
| Events | Kafka in KRaft mode, self-hosted on 3 Graviton EC2 instances (one per availability zone, replication factor 3, at least 2 in-sync replicas), fed by a transactional outbox through a relay; retry and dead-letter topics | Per-key ordering, many consumers, replay; about a third of MSK Serverless's cost at our volume | MSK Serverless, provisioned MSK, SQS, RabbitMQ |
| Scheduler | A scheduler process in the AdonisJS codebase: 2 replicas, one leader through a PostgreSQL advisory lock, each firing written to the outbox with a job-and-period key | TAT checks, month close, payout runs, purges; no extra AWS service, and a double fire does nothing | Amazon EventBridge Scheduler; plain cron in one container (a single point of failure) |
| Files | Amazon S3, SSE-KMS; S3 Object Lock for the audit copy | Documents and statements encrypted; audit log can't be altered | — |
| Compute | Amazon ECS on EC2 (Graviton instances in an Auto Scaling group, two AZs) | Cheaper for always-on services, our choice of instance types, rolling deploys | Fargate, EKS, plain EC2 with PM2 |
| Auth | Our own OTP (AdonisJS auth, hashed codes, rate limits) for agents and customers; SSO (OIDC) with Orenda's identity provider for staff | No extra service; staff offboarding stays in one place | Amazon Cognito, Keycloak |
| Edge | AWS WAF + Application Load Balancer | Rate limits, bot rules, TLS | — |
| Observability | OpenTelemetry → CloudWatch (logs, metrics) and X-Ray (traces), in ap-south-1 | Logs stay in India (A-31) | Datadog or Grafana Cloud (data residency questions) |
| Infrastructure as code | Terraform | Common, reviewable, both regions in one codebase | AWS CDK |
| CI/CD | GitHub Actions | Same place as the code and the AI review ([Part 2](../part-2/ai-review-setup.md)) | — |
| Notifications | WhatsApp Business (through a BSP, a WhatsApp Business Solution Provider), SMS (DLT-registered templates), Amazon SES email | Agents live on WhatsApp; SMS for OTP and fallback | Push notifications (a native app is out of scope for R1) |
| Document safety | Malware scan (ClamAV in the document worker) and Aadhaar masking with an open-source OCR engine in the container, before a document is marked `clean`; its own ECS service and instances | Unmasked or infected files can't be shared with a lender | The KYC vendor's masking API |
| Bank payouts | A signed bank payout file with UTR import in R1; the bank's payout API later, on the same data model | Not blocked by bank API onboarding | A payout aggregator |
| KYC | A KYC provider API for PAN check, Aadhaar-based verification (masked) and bank penny drop | One vendor, one contract | Building directly on government APIs (slow to get access) |
| Regions | ap-south-1 Mumbai; DR in ap-south-2 Hyderabad | Data stays in India (A-32) | — |
