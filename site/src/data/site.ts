// Landing-page content. Every figure here comes from the docs in /docs; the deep-dive
// pages render those docs directly.

export const REPO = 'https://github.com/Omkaragrawal/orenda-takehome';

export const problem = {
  today: [
    ['3,000 agents', 'send applications to 25 lenders by email and WhatsApp'],
    ['Status', 'is chased by phone'],
    ['Payouts', 'take months'],
    ['Nobody', 'can reconcile what a lender paid against what agents got'],
  ],
  after: [
    ['Up to 5 lenders', 'per application, one timeline per lender'],
    ['Every status change', 'reaches the agent; ops is alerted on missed TATs'],
    ['Agents are paid', 'as soon as the lender pays for their loan'],
    ['Every rupee', 'traced from the lender’s payment to the agent’s bank account'],
  ],
  scale: '20k applications and 4k disbursals a month today · 15k agents (×5) in 18 months',
};

export const decisions = [
  { title: 'Pay only after the lender pays', body: 'Matched loans are paid; only disputed ones wait. Orenda never advances money.', link: '/docs/assumptions/' },
  { title: 'Commission on Net Disbursed', body: 'A rate per lender + product + journey, in percent. Agent rates are a default plus overrides. Slabs supported, off today.', link: '/docs/part-1/02-database/' },
  { title: 'Money history is append-only', body: 'Every money event is a new row posting a balanced double-entry journal, in paise.', link: '/docs/part-1/02-database/#26-worked-loan-l-1001-in-the-ledger' },
  { title: 'TDS on what is actually transferred', body: 'Clawbacks are netted first, within one financial year.', link: '/docs/part-1/03-key-flows/#33-clawback-after-the-agent-has-been-paid' },
  { title: 'Each organisation chooses how it’s paid', body: 'Orenda pays only the org, or the org and each sub-agent.', link: '/docs/part-1/01-architecture/#15-who-uses-what' },
  { title: 'Every difference goes to a person', body: 'Even 1 paisa. Differences of ₹1 or less are approved as one batch.', link: '/docs/part-1/03-key-flows/#34-a-lender-statement-that-doesnt-match-our-records' },
  { title: 'One modular monolith on PostgreSQL', body: 'AdonisJS, with Kafka for anything slow or external. All data stays in India.', link: '/docs/part-1/01-architecture/#16-why-a-modular-monolith' },
];

export const paths = [
  { id: 'money', title: 'Money and ledger', hook: 'Paise, double entry, clawbacks, TDS across a year end', links: [
    ['Database and ledger', '/docs/part-1/02-database/'], ['Clawback flow', '/docs/part-1/03-key-flows/#33-clawback-after-the-agent-has-been-paid'], ['Reconciliation', '/docs/part-1/03-key-flows/#34-a-lender-statement-that-doesnt-match-our-records']] },
  { id: 'lenders', title: 'Lenders and tracking', hook: 'Webhooks twice and out of order, 25 lenders, TAT', links: [
    ['Webhook flow', '/docs/part-1/03-key-flows/#31-a-webhook-arrives-twice-and-out-of-order'], ['Everyday path', '/docs/part-1/03-key-flows/#30-the-everyday-path-context-for-the-four-flows'], ['Slab repricing', '/docs/part-1/03-key-flows/#32-an-organisation-crosses-a-slab-late-in-the-month']] },
  { id: 'arch', title: 'Architecture and cost', hook: 'Modular monolith, outbox + Kafka, ≈ ₹2.45 lakh a month', links: [
    ['Architecture', '/docs/part-1/01-architecture/'], ['Tech stack', '/docs/part-1/05-tech-stack/'], ['Cost', '/docs/part-1/06-cost/'], ['What I evaluated', '/docs/part-1/04-decisions/']] },
  { id: 'security', title: 'Security and DPDP', hook: 'Consent, row-level security, India-only data', links: [
    ['Security and compliance', '/docs/part-1/08-security-compliance/'], ['Tenant isolation', '/docs/part-1/08-security-compliance/#82-keeping-each-organisations-data-separate']] },
  { id: 'plan', title: 'Build plan', hook: 'Lead + 4 engineers, pilot at the end of April 2027', links: [
    ['Build plan', '/docs/part-1/07-build-plan/'], ['Assumptions', '/docs/assumptions/']] },
  { id: 'ai', title: 'AI review (Part 2)', hook: 'Every PR reviewed; blocks only where money or data is at risk', links: [
    ['AI review setup', '/docs/part-2/ai-review-setup/'], ['Config on GitHub', `${REPO}/tree/main/part-2-config`], ['Where AI was used', '/docs/ai-usage/']] },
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
export type Party = { owed: number; owes: number; cash: number; tds: number };
export type Step = {
  date: string; title: string; body: string;
  ravi: Party; acme: Party;
  lender: { receivable: number; tdsHeld: number };
  link: string;
};
const p = (owed: number, owes: number, cash: number, tds: number): Party => ({ owed, owes, cash, tds });

export const steps: Step[] = [
  { date: '12 Jan', title: 'Disbursed', body: 'Net Disbursed ₹4,50,000. The webhook arrives twice and a late “approved” follows; both are ignored. Expected: Orenda 2.5% = ₹11,250, Ravi 1.6% = ₹7,200, Acme 0.4% = ₹1,800. Nothing is posted yet.',
    ravi: p(0, 0, 0, 0), acme: p(0, 0, 0, 0), lender: { receivable: 0, tdsHeld: 0 }, link: '/docs/part-1/03-key-flows/#31-a-webhook-arrives-twice-and-out-of-order' },
  { date: '31 Jan', title: 'Invoice to Lender A', body: 'Orenda invoices ₹11,250 + ₹2,025 GST.',
    ravi: p(0, 0, 0, 0), acme: p(0, 0, 0, 0), lender: { receivable: 13275, tdsHeld: 0 }, link: '/docs/part-1/02-database/#26-worked-loan-l-1001-in-the-ledger' },
  { date: '10 Feb', title: 'Lender pays, loan released', body: 'The statement line matches on ARN and the bank cash is allocated to it. Lender A deducts its 2% TDS (₹225). L-1002 is short ₹1,125, so only that loan is held.',
    ravi: p(7200, 0, 0, 0), acme: p(2124, 0, 0, 0), lender: { receivable: 0, tdsHeld: 225 }, link: '/docs/part-1/03-key-flows/#34-a-lender-statement-that-doesnt-match-our-records' },
  { date: '12 Feb', title: 'Payout batch', body: 'A second finance user approves. Ravi: ₹7,200 − ₹144 TDS = ₹7,056. Acme: ₹1,800 + ₹324 GST − ₹36 TDS = ₹2,088. TDS is never charged on GST.',
    ravi: p(0, 0, 7056, 144), acme: p(0, 0, 2088, 36), lender: { receivable: 0, tdsHeld: 225 }, link: '/docs/part-1/02-database/#25-explaining-a-payout-months-later' },
  { date: '20 Mar', title: 'Foreclosed on day 67', body: 'Inside the 90-day window: a credit note to Lender A, and both payees owe back the gross amount. Ravi owes ₹7,200 (₹7,056 cash + ₹144 TDS); Acme owes ₹2,124 (₹2,088 cash + ₹36 TDS).',
    ravi: p(0, 7200, 7056, 144), acme: p(0, 2124, 2088, 36), lender: { receivable: -13275, tdsHeld: 225 }, link: '/docs/part-1/03-key-flows/#33-clawback-after-the-agent-has-been-paid' },
  { date: '31 Mar', title: 'Financial year ends', body: 'Orenda invoices Lender A’s other March loans, ₹40,000 + ₹7,200 GST, so after the credit note it owes ₹33,925. The ₹144 of TDS for 2026-27 is now final; netting can no longer change it, so the April payout uses the year-end fallback.',
    ravi: p(0, 7200, 7056, 144), acme: p(0, 2124, 2088, 36), lender: { receivable: 33925, tdsHeld: 225 }, link: '/docs/assumptions/' },
  { date: '10 Apr', title: 'March statement nets the credit note', body: 'Lender A pays the ₹33,925, less 2% TDS on its new ₹40,000 (₹800), so ₹33,125 arrives. Ravi’s March loans, ₹10,000, are released.',
    ravi: p(10000, 7200, 7056, 144), acme: p(0, 2124, 2088, 36), lender: { receivable: 0, tdsHeld: 1025 }, link: '/docs/part-1/02-database/#26-worked-loan-l-1001-in-the-ledger' },
  { date: '12 Apr', title: 'Recovered, TDS fallback', body: 'TDS 2% on the full ₹10,000 = ₹200; the ₹7,200 is recovered in full; Ravi gets ₹2,600. Cash ₹9,656 + TDS ₹344 = ₹10,000, his true earnings. Acme’s ₹2,124 nets from its next transfer.',
    ravi: p(0, 0, 9656, 344), acme: p(0, 2124, 2088, 36), lender: { receivable: 0, tdsHeld: 1025 }, link: '/docs/part-1/03-key-flows/#33-clawback-after-the-agent-has-been-paid' },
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
  ['Part 2. AI review on every pull request', '/docs/part-2/ai-review-setup/'],
  ['Assumptions', '/docs/assumptions/'],
  ['Where and how AI was used', '/docs/ai-usage/'],
];

export const docOrder = [
  'part-1/01-architecture', 'part-1/02-database', 'part-1/03-key-flows', 'part-1/04-decisions',
  'part-1/05-tech-stack', 'part-1/06-cost', 'part-1/07-build-plan', 'part-1/08-security-compliance',
  'part-2/ai-review-setup', 'assumptions', 'ai-usage',
];
