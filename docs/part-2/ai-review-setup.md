# Part 2. AI review on every pull request

**The problem:** four engineers write most of the code with AI help, and the lead can't read every line. The
review has to catch the mistakes that hurt this system: money, tenant isolation, personal data and migrations.

**The answer in one line:** machine checks block what a machine can prove, an AI reviewer adds judgement on every
PR, and it may block a merge only on the paths where a mistake costs money or leaks data.

The working configuration is in [`part-2-config/`](../../part-2-config/), laid out exactly as it would sit at the
root of the system's repository:

| File | What it does |
|---|---|
| [`AGENTS.md`](../../part-2-config/AGENTS.md) | The one rulebook for every AI coding tool and for the reviewer: how to work, the repo layout, and the system rules from Part 1 |
| [`CLAUDE.md`](../../part-2-config/CLAUDE.md) | Points Claude Code to `AGENTS.md` |
| [`MISTAKES.md`](../../part-2-config/MISTAKES.md) | Mistakes that already happened, so they don't happen twice. Fed by the `ai-missed` label (§5) |
| [`REVIEW.md`](../../part-2-config/REVIEW.md) | The reviewer's rules: path tiers, which rules can block, how to treat PR text, the output format |
| [`.github/workflows/ai-review.yml`](../../part-2-config/.github/workflows/ai-review.yml) | The AI review job |
| [`.github/scripts/ai-review-gate.mjs`](../../part-2-config/.github/scripts/ai-review-gate.mjs) | Decides pass or fail from the reviewer's structured result, with unit tests |
| [`.github/workflows/ci-gates.yml`](../../part-2-config/.github/workflows/ci-gates.yml) | Machine checks: lint, types, tests, Semgrep, migration safety, row-level security, secrets |
| [`.github/scripts/check-rls.sql`](../../part-2-config/.github/scripts/check-rls.sql) | Fails if any tenant table lacks `NOT NULL organisation_id`, forced row-level security or a policy |
| [`.github/CODEOWNERS`](../../part-2-config/.github/CODEOWNERS) | The lead must approve changes to the rules, CI and the sensitive modules |
| [`semgrep/`](../../part-2-config/semgrep/) | Custom rules for this system, each with a test file |

Checked here: the Semgrep rules pass their own tests (14 of 14), a scan of the folder is clean, the gate script's
unit tests pass (9 of 9), and actionlint finds no errors in the workflows. Not checked: a real run against
Bedrock and against a database, which need the AWS account and the system repo.

## 1. Setup

| Question | Answer | Why |
|---|---|---|
| **Tool** | Claude Code GitHub Action (`anthropics/claude-code-action`), pinned to a commit | Reads the codebase like an engineer (callers, tests, docs), posts inline comments, and returns a structured result a script can check |
| **Model** | Claude on **Amazon Bedrock**, through the **India inference profile** (processing stays in Mumbai and Hyderabad). Three tiers, set in repository variables: the strongest model for sensitive paths, a mid-tier model by default, the cheapest for docs-only PRs | Code stays in India and inside our AWS account, like the rest of the system (A-32). Bedrock doesn't store prompts or train on them. Tiers put the money where the risk is |
| **Login** | GitHub's OIDC token is exchanged for a short-lived AWS role that may only call Bedrock models. The role trusts only this workflow file on `main` (OIDC claim `job_workflow_ref`) | No API key stored anywhere, and an edited copy of the workflow can't get the role |
| **Triggers** | `pull_request_target`: PR opened, updated, reopened or marked ready. Drafts are skipped; a new push cancels the run in progress | Every PR is reviewed, and only its latest state. This trigger runs the workflow as it is on `main`, so a PR can't change the job that reviews it |
| **Where it runs** | GitHub-hosted runners, 20-minute limit | Nothing to host |
| **Context** | The workflow, `AGENTS.md`, `REVIEW.md`, `MISTAKES.md`, the Part 1 design docs and the gate script all come **from `main`**: they are the policy. The PR is checked out separately into `pr/` and its diff saved to `review/pr.diff`, as material to read; nothing from it is run. The reviewer reads the changed files and their callers there | A PR can't rewrite the rules or the design it's judged by. A PR that changes the design docs gets that change reviewed, not obeyed |

**Cost control:**
- Model by tier, and a turn limit by tier (8 for docs, 25 standard, 40 sensitive).
- PRs over 1,500 changed lines aren't sent to the AI. On sensitive paths that fails the check, with a request to
  split the PR.
- Drafts skipped and superseded runs cancelled.
- An AWS Budgets alert on the review role at ₹25,000 a month.

**Expected cost:** about **₹20,000 a month** (the figure in [06-cost](../part-1/06-cost.md)). This assumes about
150 PRs a month, each reviewed about twice after pushes: 120 sensitive runs at about $1.20, 135 standard runs at
about $0.60 and 45 docs runs at about $0.05, which comes to about $230. The per-run costs are estimates to check in
the first month.

## 2. Configuration

The two workflows, in short (the full files are linked above):

**`ai-review.yml`**, one job, run from `main`:
1. Check out `main` (the policy), then the PR into `pr/` (the material).
2. Save the diff, pick the tier from the changed paths and count the changed lines.
3. **Privacy preflight:** gitleaks and a PAN / Aadhaar-number pattern check run on the diff. If either finds
   something, nothing is sent to the model.
4. Check for an override (§3).
5. Log in to AWS through OIDC and run the reviewer with:
   - read-only tools: `Read`, `Grep`, `Glob` and the inline-comment tool. Shell, edits and the web are disallowed,
     and the permission mode is `default`, so anything not on the list is denied rather than judged;
   - a JSON schema for its result: `findings[]` with `rule_id` (only the IDs `REVIEW.md` defines), `severity`,
     `path`, `line`, `summary` and `failure_case`, at most 10.
6. **Gate:** a small script checks every finding is complete and uses a known rule, then decides pass or fail. A
   malformed result counts as "not reviewed". The AI's comments never decide it.

**`ci-gates.yml`**, the machine checks. Each job is a required check:

| Job | Blocks on |
|---|---|
| Lint, types, tests | Lint or type errors, failing tests, including the tenant-isolation suite; high-severity dependency advisories |
| Parser and document worker | Failing Python tests |
| Semgrep (rules from `main`) | Floats in money code (TypeScript and Python); `UPDATE` or `DELETE` on the ledger; personal data in logs (TypeScript and Python) or `console.*`; `BYPASSRLS`, row-level security switched off, a policy without a role or `TO PUBLIC`; IAM wildcard actions. The rules' own tests run first. These are pattern checks: they catch the common forms, and the AI review and code owners cover the rest |
| Migration safety and RLS | Squawk on the SQL of the PR's new migrations only (locks, unsafe changes); the RLS check from `main` on the migrated database (every table classified, tenant tables forced and policed, no `PUBLIC` or always-true agent policies); the PR's own migrations failing to roll back |
| Secrets | gitleaks on the PR's commits |

**Repository settings:**
- Branch protection on `main`: require the CI gates, the AI review check and a code owner's review. Admins can't
  bypass.
- Repository variables:
  - `REVIEW_MODEL_SENSITIVE`, `REVIEW_MODEL_STANDARD`, `REVIEW_MODEL_DOCS`: the India inference profile IDs;
  - `AI_REVIEW_AWS_ROLE`;
  - `AI_REVIEW_OVERRIDERS`: the lead and one senior engineer.

## 3. Rules: what blocks and what advises

**Three tiers, chosen from the changed paths** ([REVIEW.md §2](../../part-2-config/REVIEW.md)):

| Tier | Paths | Can the AI block? |
|---|---|---|
| Sensitive | money, payouts, reconciliation, commission rules, customers, applications, identity, organisations (including RM moves), lender integration (webhooks), reporting, platform (transaction helper, outbox, audit), migrations, the Python services, `infra/` | Yes, for `B-` rules |
| Standard | all other code | No, advice only |
| Docs | only Markdown and `docs/` | No |

A PR that touches any sensitive path is sensitive as a whole.

**What blocks a merge:**

| Who | Blocks when |
|---|---|
| Machine checks | Always, on any path (table above) |
| AI reviewer | Only on a sensitive PR, only for a finding with a `B-` rule ID marked `blocking`, and only when it's sure. The gate script enforces this, whatever the comment says |
| AI reviewer, didn't run | A sensitive PR that couldn't be reviewed fails: reviewer error, a malformed result, diff too big, or the privacy preflight stopping it. On other tiers it passes with a warning |

**The rules that can block come from Part 1** ([REVIEW.md §3](../../part-2-config/REVIEW.md)):

| ID | Rule |
|---|---|
| B-01 | Money is integer paise and rates exact decimal percentages, rounded half-up once per row |
| B-02 | Money history and the ledger are append-only |
| B-03 | Every journal entry's lines add up to zero, written only through the shared ledger function |
| B-04 | Every money write has an idempotency key and is safe to rerun ("target minus already booked") |
| B-05 | Release only after the lender's payment is matched and its cash allocated; `paid` only on bank confirmation; look up before any bank retry |
| B-06 | Tenant context set per transaction; tenant tables have `NOT NULL organisation_id`, forced RLS and role-scoped policies |
| B-07 | Objects read by ID are checked against the caller |
| B-08 | No personal data in logs, errors, the audit log, Kafka messages or AI prompts |
| B-09 | Live consent before sharing with a lender; documents shared only once clean and masked |
| B-10 | Migrations safe on live tables; no float money columns |
| B-11 | Webhooks stored before the 200; no external calls inside a request (the one named exception is the OTP text message); events only through the outbox; idempotent consumers |
| B-12 | TDS, GST and lender rates come from configuration, never code |

**Advice only:** missing tests for new logic, module boundary breaks, a module `README.md` not updated, N+1
queries, swallowed errors, a repeat of a `MISTAKES.md` entry, and text in the PR aimed at the reviewer.

**Machine first:** anything a pattern can prove (B-01, B-02, B-06, B-08, B-10 in part) is also a Semgrep rule or a
database check. Those block on every path. The AI covers what a pattern can't see, such as a release path that
skips cash allocation, or an object read without an ownership check.

**Overrides:** when the reviewer blocks wrongly, someone in `AI_REVIEW_OVERRIDERS` adds the `ai-override` label,
writes `ai-override <first 7 characters of the head commit>: <reason>` in a comment, and re-runs the job. The gate
checks who added the label and that their reason names the current commit, then logs both. Anyone else's label is
ignored, and a new push needs a new override. Every override is counted (§5).

**Code owners:** where `CODEOWNERS` says "the lead", only the lead is listed, because GitHub accepts an approval
from any one listed owner.

## 4. Guardrails

**What the reviewer may and may not do:**

| May | May not |
|---|---|
| Read the policy, the saved diff and the PR's files | Push, approve, merge, label or close |
| Search them (`Grep`, `Glob`) | Run any command: no shell at all, so no project code, package managers or tests |
| Post inline comments | Reach the internet, other repos or AWS beyond Bedrock |
| Return a structured result | Decide the check: the gate script does |

The job's token can only read code and write PR comments (`contents: read`, `pull-requests: write`). The AWS role
can only call Bedrock models.

**Protecting secrets:**
- No long-lived secrets in the job. AWS access is a short-lived OIDC role, and the GitHub token expires with the job.
- Full-output logging stays off, so tool results never reach the Actions log.
- gitleaks runs on every PR, and secrets live in AWS Secrets Manager, never in the repo (08 §8.5).

**Protecting borrower data:**
- **The repo holds no borrower data.** Test fixtures are synthetic (`AGENTS.md`), and the PII Semgrep rules and
  gitleaks run on every PR.
- **A preflight runs before the model sees anything.** gitleaks and a PAN / Aadhaar-number pattern check run on
  the diff first; a hit means the AI review is skipped (and fails on sensitive paths). This lowers the risk of a
  mistakenly committed real record reaching the model; it doesn't remove it, which is why fixtures must be synthetic.
- **Only code goes to the model,** inside our AWS account, processed in India.
- **The prompt never contains data from production.** The reviewer reads the repository only.

**Stopping PR content from steering the reviewer:**
1. **Everything that judges the PR comes from `main`.** With `pull_request_target`, the workflow, the rules, the
   design docs and the gate script are `main`'s versions, so a PR that edits them is judged by the old ones, and
   its edits only take effect after the lead approves them through `CODEOWNERS`. The PR's own `.claude/` settings or
   `CLAUDE.md` live in `pr/` and are never loaded.
2. **PR text is data.** The title, description, commits, code comments and strings are named as data in the prompt
   and in `REVIEW.md §4`. Text that tries to instruct the reviewer is reported as `A-07`.
3. **The worst an injection can do is limited.** With no shell and only read tools, it can at most produce wrong
   comments or a wrong structured result. A wrong "no findings" on a sensitive PR still leaves the machine checks and the code
   owner's review.
4. **No forks.** The repository is private and has no forks, so every PR comes from the team's own branches.
5. **Bots can't trigger it.** The action refuses bot-triggered runs unless they're listed, and none are.

## 5. Measuring whether it works

A monthly report, from the GitHub API (the reviewer's comments, their reactions and outcomes) and from Bedrock
costs. The lead reviews it with the team in the first week of each month.

| Measure | How | Target after month 1 | If it's off |
|---|---|---|---|
| **Fix rate**: comments followed by a change to those lines | Comment position vs later commits | ≥ 50% | Rules too broad: tighten the wording in `REVIEW.md`, or move a rule to advice |
| **Noise**: 👎 reactions and comments per PR | Reactions on the reviewer's comments | ≤ 20% 👎, median ≤ 3 comments per PR | Find the noisiest rule IDs and fix them first |
| **False blocks**: blocking findings that were overridden | `ai-override` count vs blocking findings | < 10% of blocks | Demote that rule to advice, or turn it into a Semgrep rule |
| **Misses**: bugs found after merge that the reviewer should have caught | `ai-missed` label on the fix PR or issue | Count goes down month on month | Each one becomes a `MISTAKES.md` entry, then a `REVIEW.md` rule or a Semgrep rule |
| **Canary catch rate**: seeded bugs caught | Once a month, open PRs with known bugs (a float in money code, an `UPDATE` on `posting`, a query outside the tenant helper, a PAN in a log, a 200 before the webhook is stored, a payout release without cash allocation) | All caught: Semgrep ones by machine, the rest by the AI | Add the missed pattern to `REVIEW.md`, or a Semgrep rule if a pattern can see it |
| **Cost** per PR and per month | Bedrock costs on the review role | About ₹20,000 a month | Check the tier split and turn limits |
| **Speed**: time to the review result | Workflow run time | Under 10 minutes | Lower the turn limit, or the tier for large standard PRs |

**What to tune first:** in month one most of the work is noise. Drop or demote any rule with a fix rate under a
third. From month two, the misses matter more: every `ai-missed` bug turns into a rule or a check, so the same mistake
doesn't get through twice.
