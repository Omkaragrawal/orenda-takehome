# Where and how AI was used

The brief allows AI tools and asks me to say where and how. I used three tools, in different roles.

| Tool | Role | What it did |
|---|---|---|
| **Claude** (Claude Code, Anthropic) | Drafting and research partner | Read the brief and my notes, researched DPDP and CERT-In obligations, analysed the CA's current payout sheet (column meanings, Net vs gross disbursed, payee codes), drafted the docs and diagrams to my decisions, and checked the worked-loan arithmetic |
| **Codex** (OpenAI) | Hostile reviewer | Critiqued the outline and the plan as a sceptical panelist: ledger sub-accounts, slab race conditions, webhook ordering, reconciliation depth, the build plan's realism |
| **Antigravity** (Google Gemini) | Second hostile reviewer | Ran the same critique independently. Where both reviewers raised the same point, I treated it as a priority |

## What I decided myself

The AI tools proposed options and found problems. The calls below are mine:
- paying agents only after the lender pays;
- releasing matched loans while holding only the disputed ones;
- commission on Net Disbursed;
- flat rates with default + override, and slabs supported but off;
- TDS on the transferred amount, with netting;
- the payout mode each organisation chooses;
- maker-checker within the product team;
- append-only payout events plus a summary table;
- Node.js as the backend language;
- the stakeholder list.

Some calls changed during the work. I first planned early payout as the default. Both reviewers challenged the
credit exposure, and I checked it against how payouts work today, so I replaced it with payout after the lender pays.

## What changed because of the reviews

- One double-entry account per lender and per payee, and a balanced posting table for the worked loan.
- Slab repricing as "target minus already booked" under a lock, so it is safe to retry.
- Webhook ordering by an allowed-transition table instead of timestamps.
- Three-way reconciliation (our records, the lender's statement, the bank) with explicit exception classes.
- A build plan that puts business operations first, with a shadow statement cycle before live payouts.

## Checks

I reviewed the design decisions and the documents before committing them. Diagrams were rendered to check their syntax, and the worked-loan figures
were recalculated independently. No borrower data, real agent data or Orenda confidential data was sent to any tool
beyond the brief and the sample sheet I was given.
