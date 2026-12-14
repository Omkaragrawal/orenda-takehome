# AGENTS.md

Rules for every AI coding tool used in this repository (Claude Code, Codex, Cursor and others), and for the AI
reviewer. This is the one source of repository guidance: `CLAUDE.md` points here.

The system is described in `docs/` (architecture, database, key flows, security). When a rule below names a doc,
read that doc before changing the code it covers.

## Before you write code

1. Read [MISTAKES.md](MISTAKES.md). Every entry there is a mistake that already happened in this repo.
2. Read the code you will change, its callers and the module's `README.md`.
3. State your assumptions. If a product, money or data decision is missing, ask; don't guess.

## How to work

- **Smallest complete change.** Do what was asked, all of it, and nothing more. Report anything else you notice
  instead of fixing it.
- **Match the module's existing patterns.** Use the shared helpers (transaction helper, money helpers, logger).
- **Fail loud.** "Done" means tested. Say what you skipped or could not check.
- **Never** commit secrets, real borrower data or production copies. Test data is synthetic.
- **Update the module's `README.md`** when its behaviour, events or tables change.

## Repository layout

| Path | What it holds |
| --- | --- |
| `app/modules/<module>/` | AdonisJS modules: `identity`, `organisations`, `customers`, `applications`, `lender_integration`, `commission_rules`, `money`, `payouts`, `reconciliation`, `reporting`, `platform` |
| `database/migrations/` | Lucid migrations, with raw SQL for RLS policies and triggers |
| `services/parser/` | Python statement parser |
| `services/document_worker/` | Python malware scan and Aadhaar masking |
| `infra/` | Terraform |
| `tests/` | Japa tests, including the tenant-isolation suite |

A module writes only its own tables. Another module's data is reached through that module's public functions or
its events, never by importing its internals.

## System rules (these are what the reviewer checks)

### Money (`money`, `payouts`, `reconciliation`, `commission_rules`, `services/parser`)

- Money is integer **paise** in `bigint`. Rates are **percentages** stored as exact decimals (`numeric(6,4)`,
  e.g. `2.5000`) and handled with the money helper, never as JavaScript numbers. No `number` arithmetic on money,
  no floats, no `parseFloat`, no `toFixed`.
- A calculated amount (base × rate ÷ 100) is rounded **half-up to the paisa, once per calculated row**, using the shared
  money helper. Never `Math.round` on money.
- `payout_event`, `journal_entry`, `posting`, `payout_line_item` and `audit_log` are **append-only**. A correction
  is a new row that points at what it corrects. Never `UPDATE` or `DELETE` them.
- Every money movement is written as one journal entry with at least two lines (where the money came from and
  where it went), and the lines must add up to zero; otherwise money appeared or vanished. Write entries only
  through the shared ledger function, which checks the total before saving, never by inserting lines one at a time.
- Every money write has an **idempotency key** and is safe to run twice.
- A payout is released only after the lender's payment for that loan is matched and its cash allocated.
- `paid` is posted only on a bank-confirmed settlement. An unknown bank outcome is looked up before any retry.
- TDS and GST rates come from configuration, never from code.

### Tenancy and access (every module)

- Every unit of work runs inside the transaction helper, which sets `app.org_id`, `app.agent_id` and
  `app.actor_scope` with `SET LOCAL`. No query outside it.
- Every tenant table has `organisation_id NOT NULL`, row-level security enabled **and forced**, and policies
  written `TO` a role. Foreign keys between tenant tables are composite with `organisation_id`.
- Never grant `BYPASSRLS`, and never disable or drop row-level security.
- Check the caller against every object read by ID (no "guess the ID" access).

### Personal data (`customers`, `applications`, `identity`, `services/document_worker`)

- Never log personal data: PAN, Aadhaar, mobile, email, date of birth, bank account. Use the logger, which redacts;
  never `console.*`.
- The audit log stores record IDs and which fields changed, never the values.
- Phone numbers are stored encrypted, so they can't be searched. To find a number, search by its fingerprint
  (`number_hmac`, made with a secret key from AWS Secrets Manager), never by the plain number. A fingerprint
  without the key would be reversible: there are only about 10 billion mobile numbers to try.
- Check for a live `consent` row before sharing anything with a lender.
- A document is shared only when `scan_status = clean` and Aadhaar is masked.

### Migrations (`database/migrations/`)

- Migrations must be safe on a live table: add a column nullable or with a constant default, create indexes
  concurrently, backfill in batches, then add the constraint. Squawk checks the generated SQL.
- Money columns are `bigint` paise and rates `numeric(6,4)` percentages. Never `real`, `double precision` or
  `float`.

### Integrations (`lender_integration`, `payouts`)

- A webhook is verified, stored raw with its outbox row in one transaction, and only then answered with 200.
- Writes that must reach Kafka go through the **outbox**, in the same transaction as the change.
- Every consumer is idempotent on its business key.
- Calls to lenders, the bank, KYC or messaging never run inside a user's request; they go through Kafka.

## Commands

| What | Command |
| --- | --- |
| Lint, types | `npm run lint`, `npm run typecheck` |
| Tests | `node ace test` (needs the local Postgres from `docker compose up db`) |
| Tenant-isolation tests only | `node ace test --tags=tenancy` |
| Semgrep rules and their tests | `semgrep scan --config semgrep --exclude semgrep --error`, `semgrep --test semgrep` |
| Migration SQL for review | `node ace migration:run --dry-run` |
| Parser tests | `cd services/parser && pytest` |

## Never, without the lead's explicit approval

- Run anything against a shared database (staging or production), or run migrations or seeds there.
- Change `REVIEW.md`, this file, `semgrep/`, `.github/` or `CODEOWNERS`.
- Add a dependency.
- Disable a test, a lint rule or a Semgrep rule to make a change pass.
