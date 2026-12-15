// Landing-page content. Every figure here comes from the docs in /docs; the deep-dive
// pages render those docs directly.

export const REPO = 'https://github.com/Omkaragrawal/orenda-takehome';

export const brief1 = '3,000 agents send loans to 25 lenders by email and WhatsApp, and payouts run on spreadsheets. One platform: apply to up to five lenders, track each one, and explain every rupee of commission.';

// What a lead here has to do, and where the evidence is.
export const pillars = [
  {
    id: 'architect', title: 'Architect', line: 'A backend that is correct, lean and cheap to run.',
    points: [
      ['Money that can’t drift', 'Integer paise, exact-decimal percentages, an append-only double-entry ledger. Every payout traces back to its rule, statement line and webhook.', '/docs/part-1/02-database/#25-explaining-a-payout-months-later'],
      ['Pay only after the lender pays', 'Orenda never advances money; matched loans are paid, disputed ones wait.', '/docs/assumptions/'],
      ['One modular monolith', 'AdonisJS on PostgreSQL, with an outbox and Kafka for anything slow. Five people can run it.', '/docs/part-1/01-architecture/#16-why-a-modular-monolith'],
      ['≈ ₹2.45 lakh a month', 'Kafka on EC2, ECS on EC2, no BI tool in release 1: each choice made for cost.', '/docs/part-1/06-cost/'],
    ],
  },
  {
    id: 'lead', title: 'Lead the team', line: 'Juniors move fast, and can’t break the things that matter.',
    points: [
      ['Clear ownership', 'Four engineers, each owning a slice end to end; the lead pairs on the ledger.', '/docs/part-1/07-build-plan/#71-who-owns-what'],
      ['Guardrails, not gatekeeping', 'Database rules, Semgrep checks and tests block what a machine can prove.', '/docs/part-2/ai-review-setup/#2-configuration'],
      ['Smart review on every PR', 'An AI reviewer that knows this system’s rules, blocking only where money or data is at risk.', '/docs/part-2/ai-review-setup/'],
      ['A learning loop', 'Every missed bug becomes a MISTAKES.md entry, then a rule.', '/docs/part-2/ai-review-setup/#5-measuring-whether-it-works'],
    ],
  },
  {
    id: 'run', title: 'Run it', line: 'Problems show up before an agent or a lender notices.',
    points: [
      ['Ten alerts that matter', 'Outbox lag, dead letters, the daily trial balance, unknown bank outcomes, ageing exceptions…', '/docs/part-1/09-observability/#92-the-alerts-that-matter'],
      ['Safe to retry', 'Idempotency keys on every money write; look up a bank transfer before any retry.', '/docs/part-1/08-security-compliance/#84-protecting-the-money'],
      ['On-call with runbooks', 'Weekly rotation among the engineers; the lead is escalation for money and security.', '/docs/part-1/09-observability/#94-who-responds-and-how'],
      ['Data stays in India', 'Mumbai, DR in Hyderabad, restore drilled every quarter.', '/docs/part-1/08-security-compliance/#81-dpdp-and-related-technology-obligations'],
    ],
  },
];

// Leading the team.
export const owners = [
  ['Lead', 'Architecture, infrastructure, pairing on the ledger and payout core, security and DPDP, AI review, code reviews, the pilot'],
  ['E1 · Node', 'Commission rules and approvals, payout events and ledger, clawback, TDS and GST, migrating open balances'],
  ['E2 · Python + Node', 'Statement parser, three-way reconciliation, exceptions, the shadow cycle, finance reports'],
  ['E3 · Node', 'Lender model, ops manual path, webhooks, status mapping, lender APIs, TAT, the bank file'],
  ['E4 · TypeScript', 'Agent and organisation app, back-office consoles, dashboards'],
];
export const guards = [
  ['The ledger is append-only', 'Database triggers reject UPDATE and DELETE; Semgrep blocks them in code and SQL.'],
  ['Organisations stay apart', 'Row-level security is forced on every tenant table, and CI checks every table is classified.'],
  ['No floats near money', 'Semgrep blocks float conversions and decimal literals in money code, in TypeScript and Python.'],
  ['Migrations are safe', 'Squawk lints the SQL of every new migration, and the PR’s migrations must roll back.'],
  ['No secrets or borrower data', 'gitleaks on every PR, and a preflight before any code reaches the AI reviewer.'],
];
export const reviewFlow = [
  ['Machine checks', 'Lint, types, tests, Semgrep, migrations, RLS, secrets. Block on any path.'],
  ['AI review', 'By tier. Blocks only sensitive paths, for listed rules, from main’s copy of the rules.'],
  ['Code owner', 'The lead approves money, schema, tenancy and the rules themselves.'],
  ['Merge', 'A wrong block is overridden for that commit only, with a logged reason.'],
];
export const milestones = [
  ['Week 0', 'Bank, SMS and WhatsApp onboarding started before the team does'],
  ['29 Jan', 'Applications off email and WhatsApp, for all 25 lenders'],
  ['12 Mar', 'The whole money path end to end on test data'],
  ['Mid-Mar', 'A shadow cycle checked line by line against today’s sheet'],
  ['30 Apr', 'Pilot: 2–3 organisations on live payouts'],
];

// Cost and performance (06-cost.md, estimates ±30%, Dec 2026).
export const cost = {
  today: { infra: 1.45, vendors: 1.0, total: 2.45 },
  scale: { infra: 3.8, vendors: 3.45, total: 7.25 },
  choices: [
    ['Kafka on EC2', '≈ $250 a month, against ≈ $680 for MSK Serverless'],
    ['ECS on EC2', 'Cheaper than Fargate for services that are always on'],
    ['One modular monolith', 'One deployable, one database, no service mesh to run'],
    ['No BI tool in release 1', 'Dashboards in the app; Metabase later, for staff only'],
    ['Read replica only at scale', 'Reports move to a replica before the primary is scaled up'],
  ],
  load: [
    ['~10 requests/s', 'peak today; ~50/s at 15,000 agents'],
    ['4,000 disbursals', 'a month today; 20,000 at 15,000 agents'],
    ['~20 GB', 'database after a year; ~100 GB at scale'],
  ],
  levers: 'Messaging is the line that grows fastest: send only the statuses agents care about, and use in-app notifications first.',
};

// Running it (09-observability.md, a proposal).
export const alerts = [
  ['Outbox lag', 'oldest unsent row > 2 min'],
  ['Dead-letter message', 'any message'],
  ['Consumer lag', '> 5 min behind'],
  ['Trial balance not zero', 'daily; pages the lead'],
  ['Bank vs ledger', 'daily comparison differs'],
  ['Unknown bank outcome', '> 1 hour; look up, never retry'],
  ['Exceptions ageing', '> 3 business days'],
  ['Webhook signatures', '> 5 failures in 10 min'],
  ['Missed scheduler period', 'the catch-up fired'],
  ['API errors or latency', '5xx > 1% or p95 > 1 s'],
];

// The clickable system map: the HLD in five layers.
export type MapNode = { id: string; label: string; summary: string; link: string };
export const layers: { id: string; title: string; note: string; nodes: MapNode[] }[] = [
  { id: 'users', title: 'Who uses it', note: 'One door in: WAF + load balancer', nodes: [
    { id: 'agents', label: 'Agents, RMs, org admins', summary: 'Apply to up to 5 lenders at once, one timeline per lender. RMs are senior agents who act only on their own applications and their team’s, across organisations.', link: '/docs/part-1/01-architecture/#15-who-uses-what' },
    { id: 'staff', label: 'Ops, product, finance, CXO', summary: 'Back-office consoles. Product rate changes and finance payout batches each need a maker and a different checker.', link: '/docs/part-1/08-security-compliance/#83-roles-and-permissions' },
    { id: 'customers', label: 'Customers', summary: 'Two OTP consents from their own phone: first to Orenda, then per lender, before anything is shared.', link: '/docs/part-1/08-security-compliance/#81-dpdp-and-related-technology-obligations' },
  ] },
  { id: 'sync', title: 'Synchronous', note: 'A request waits only for our own database (OTP text is the one direct call)', nodes: [
    { id: 'web', label: 'Next.js app + consoles', summary: 'Bespoke UI only for agents and organisations; back-office consoles use an admin UI framework over the same API.', link: '/docs/part-1/05-tech-stack/' },
    { id: 'api', label: 'AdonisJS modular monolith', summary: 'Eleven modules with enforced boundaries, one database, one deployable. Money needs single-database transactions.', link: '/docs/part-1/01-architecture/#16-why-a-modular-monolith' },
    { id: 'webhook', label: 'Webhook intake', summary: 'Verify, store raw with an outbox row in one transaction, then answer 200. Duplicates are dropped at the door.', link: '/docs/part-1/03-key-flows/#31-a-webhook-arrives-twice-and-out-of-order' },
    { id: 'scheduler', label: 'Scheduler', summary: 'Two replicas, one leader through a PostgreSQL lock. Each firing is keyed by job and period, so a double fire does nothing.', link: '/docs/part-1/01-architecture/#12-what-runs-where' },
  ] },
  { id: 'data', title: 'Data', note: 'Integer paise, percentages as exact decimals', nodes: [
    { id: 'ledger', label: 'Double-entry ledger', summary: 'Every money movement is one journal entry whose lines add up to zero. Append-only payout events, explainable months later.', link: '/docs/part-1/02-database/#26-worked-loan-l-1001-in-the-ledger' },
    { id: 'rls', label: 'Row-level security', summary: 'Every tenant row has an organisation (independents get an organisation of one). Context set per transaction; fails closed.', link: '/docs/part-1/08-security-compliance/#82-keeping-each-organisations-data-separate' },
    { id: 's3', label: 'S3 documents', summary: 'Pass-through: scanned, Aadhaar masked, every version purged after the window. Audit copy under Object Lock.', link: '/docs/part-1/08-security-compliance/#81-dpdp-and-related-technology-obligations' },
  ] },
  { id: 'async', title: 'Asynchronous', note: 'Outbox → Kafka → workers', nodes: [
    { id: 'kafka', label: 'Kafka on EC2', summary: 'Three brokers, one per AZ, keyed by application-lender. The outbox is the record, so topics can be rebuilt.', link: '/docs/part-1/01-architecture/#12-what-runs-where' },
    { id: 'slab', label: 'Slab repricing', summary: 'Target minus already booked, under one lock: safe to run twice, and it re-tiers down before month close.', link: '/docs/part-1/03-key-flows/#32-an-organisation-crosses-a-slab-late-in-the-month' },
    { id: 'clawback', label: 'Clawback + payouts', summary: 'Recoveries are netted from the next transfer; TDS on the amount transferred; a year end switches to the fallback.', link: '/docs/part-1/03-key-flows/#33-clawback-after-the-agent-has-been-paid' },
    { id: 'recon', label: 'Reconciliation', summary: 'Three-way: our records, the lender’s statement, and the bank. A loan is released only when its cash is allocated.', link: '/docs/part-1/03-key-flows/#34-a-lender-statement-that-doesnt-match-our-records' },
  ] },
  { id: 'outside', title: 'Outside systems', note: 'Called by workers, never inside a request', nodes: [
    { id: 'lenders', label: '25 lenders', summary: '~12 with APIs and webhooks; ~13 by portal, email or Excel, updated by ops through the same raw-event path.', link: '/docs/part-1/03-key-flows/#30-the-everyday-path-context-for-the-four-flows' },
    { id: 'bank', label: 'Bank', summary: 'Release 1 pays by signed bank file with UTRs imported back; the bank API later, on the same data model.', link: '/docs/part-1/04-decisions/' },
    { id: 'vendors', label: 'KYC, SMS, WhatsApp', summary: 'OTP goes straight to the SMS vendor with a backup; status updates go out through Kafka.', link: '/docs/part-1/01-architecture/#12-what-runs-where' },
  ] },
];

// Follow loan L-1001. Amounts in rupees. `owed` = Orenda owes them; `owes` = they owe Orenda.
// Two payout modes: `separate` (Orenda pays Ravi and Acme each their share) and `org_only` (Orenda pays Acme the
// whole 2%, and Acme pays Ravi itself). Figures match docs/part-1/02-database.md §2.6.
export type Party = { owed: number; owes: number; cash: number; tds: number };
export type Step = {
  date: string; title: string; body: string; bodyOrg?: string;
  ravi: Party; acme: Party; acmeOrg: Party;
  lender: { receivable: number; tdsHeld: number };
  link: string;
};
const p = (owed: number, owes: number, cash: number, tds: number): Party => ({ owed, owes, cash, tds });

export const steps: Step[] = [
  { date: '12 Jan', title: 'Disbursed: owed from today',
    body: 'Net Disbursed ₹10,00,000. The DISBURSED webhook arrives twice and a late “approved” follows: the first DISBURSED is applied, the duplicate is dropped and the late “approved” is ignored. From today Orenda owes the commission, to be paid once Lender A pays: Ravi 1.6% = ₹16,000; Acme 0.4% = ₹4,000 + ₹720 GST.',
    bodyOrg: 'Net Disbursed ₹10,00,000. The DISBURSED webhook arrives twice and a late “approved” follows: the first DISBURSED is applied, the duplicate is dropped and the late “approved” is ignored. From today Orenda owes Acme the whole 2% = ₹20,000 + ₹3,600 GST, to be paid once Lender A pays. Acme pays Ravi itself.',
    ravi: p(16000, 0, 0, 0), acme: p(4720, 0, 0, 0), acmeOrg: p(23600, 0, 0, 0), lender: { receivable: 0, tdsHeld: 0 }, link: '/docs/part-1/03-key-flows/#31-a-webhook-arrives-twice-and-out-of-order' },
  { date: '31 Jan', title: 'Invoice to Lender A', body: 'Orenda invoices Lender A ₹25,000 (2.5%) + ₹4,500 GST.',
    ravi: p(16000, 0, 0, 0), acme: p(4720, 0, 0, 0), acmeOrg: p(23600, 0, 0, 0), lender: { receivable: 29500, tdsHeld: 0 }, link: '/docs/part-1/02-database/#26-worked-loan-l-1001-in-the-ledger' },
  { date: '10 Feb', title: 'Lender pays: now payable', body: 'The statement line matches on ARN and the bank cash is allocated to it; Lender A deducts its 2% TDS (₹500). What Orenda has owed since 12 Jan can now be paid. L-1002 is short ₹1,125, so only that loan is held.',
    ravi: p(16000, 0, 0, 0), acme: p(4720, 0, 0, 0), acmeOrg: p(23600, 0, 0, 0), lender: { receivable: 0, tdsHeld: 500 }, link: '/docs/part-1/03-key-flows/#34-a-lender-statement-that-doesnt-match-our-records' },
  { date: '12 Feb', title: 'Payout batch', body: 'A second finance user approves. Ravi: ₹16,000 − ₹320 TDS = ₹15,680. Acme: ₹4,000 + ₹720 GST − ₹80 TDS = ₹4,640. TDS is taken at transfer, never on GST.',
    bodyOrg: 'A second finance user approves. Acme: ₹20,000 + ₹3,600 GST − ₹400 TDS = ₹23,200. TDS is taken at transfer, never on GST.',
    ravi: p(0, 0, 15680, 320), acme: p(0, 0, 4640, 80), acmeOrg: p(0, 0, 23200, 400), lender: { receivable: 0, tdsHeld: 500 }, link: '/docs/part-1/02-database/#25-explaining-a-payout-months-later' },
  { date: '20 Mar', title: 'Foreclosed on day 67', body: 'Inside the 90-day window: a credit note to Lender A, and both payees owe back the gross amount. Ravi owes ₹16,000 (₹15,680 cash + ₹320 TDS); Acme owes ₹4,720 (₹4,640 cash + ₹80 TDS).',
    bodyOrg: 'Inside the 90-day window: a credit note to Lender A, and Acme owes back the gross amount: ₹23,600 (₹23,200 cash + ₹400 TDS).',
    ravi: p(0, 16000, 15680, 320), acme: p(0, 4720, 4640, 80), acmeOrg: p(0, 23600, 23200, 400), lender: { receivable: -29500, tdsHeld: 500 }, link: '/docs/part-1/03-key-flows/#33-clawback-after-the-agent-has-been-paid' },
  { date: '31 Mar', title: 'March loans; year ends', body: 'Ravi’s other March loans (₹15,62,500 net) are owed from their disbursal dates: Ravi ₹25,000; Acme ₹6,250 + ₹1,125 GST. Lender A is invoiced ₹1,18,000 for March, so after the credit note it owes ₹88,500. The ₹320 of TDS for 2026-27 is final, so the April payout uses the year-end fallback.',
    bodyOrg: 'The other March loans (₹15,62,500 net) are owed from their disbursal dates: Acme’s organisation total ₹31,250 + ₹5,625 GST. Lender A is invoiced ₹1,18,000 for March, so after the credit note it owes ₹88,500. The ₹400 of TDS for 2026-27 is final, so the April payout uses the year-end fallback.',
    ravi: p(25000, 16000, 15680, 320), acme: p(7375, 4720, 4640, 80), acmeOrg: p(36875, 23600, 23200, 400), lender: { receivable: 88500, tdsHeld: 500 }, link: '/docs/assumptions/' },
  { date: '10 Apr', title: 'March statement nets the credit note', body: 'Lender A pays the ₹88,500, less 2% TDS on its new ₹1,00,000 (₹2,000), so ₹86,500 arrives. The March loans can now be paid.',
    ravi: p(25000, 16000, 15680, 320), acme: p(7375, 4720, 4640, 80), acmeOrg: p(36875, 23600, 23200, 400), lender: { receivable: 0, tdsHeld: 2500 }, link: '/docs/part-1/02-database/#26-worked-loan-l-1001-in-the-ledger' },
  { date: '12 Apr', title: 'Recovered, TDS fallback', body: 'Ravi: TDS 2% on the full ₹25,000 = ₹500, and the ₹16,000 is recovered in full: ₹8,500. Acme: ₹7,375 − ₹125 TDS − ₹4,720 = ₹2,530. Each payee’s cash plus TDS equals what it truly earned.',
    bodyOrg: 'Acme: ₹31,250 + ₹5,625 GST − ₹625 TDS − ₹23,600 recovered = ₹12,650. Cash plus TDS equals its true March total.',
    ravi: p(0, 0, 24180, 820), acme: p(0, 0, 7170, 205), acmeOrg: p(0, 0, 35850, 1025), lender: { receivable: 0, tdsHeld: 2500 }, link: '/docs/part-1/03-key-flows/#33-clawback-after-the-agent-has-been-paid' },
];

export const brief = [
  ['1. Architecture, sync vs async, outside systems', '/docs/part-1/01-architecture/'],
  ['2. Database design, explaining a payout later', '/docs/part-1/02-database/'],
  ['3. Key flows: webhook, slab, clawback, statement mismatch', '/docs/part-1/03-key-flows/'],
  ['4. What I evaluated', '/docs/part-1/04-decisions/'],
  ['5. Tech stack', '/docs/part-1/05-tech-stack/'],
  ['6. Cost', '/docs/part-1/06-cost/'],
  ['7. Build plan', '/docs/part-1/07-build-plan/'],
  ['8. Security and compliance', '/docs/part-1/08-security-compliance/'],
  ['9. Observability and running it (my proposal)', '/docs/part-1/09-observability/'],
  ['Part 2. AI review on every pull request', '/docs/part-2/ai-review-setup/'],
  ['Assumptions', '/docs/assumptions/'],
  ['Where and how AI was used', '/docs/ai-usage/'],
];

export const docOrder = [
  'part-1/01-architecture', 'part-1/02-database', 'part-1/03-key-flows', 'part-1/04-decisions',
  'part-1/05-tech-stack', 'part-1/06-cost', 'part-1/07-build-plan', 'part-1/08-security-compliance', 'part-1/09-observability',
  'part-2/ai-review-setup', 'assumptions', 'ai-usage',
];
