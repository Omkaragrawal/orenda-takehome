#!/usr/bin/env node
// AI review gate. Loaded from the base branch by .github/workflows/ai-review.yml.
//
//   node ai-review-gate.mjs override  -> writes override=true|false to $GITHUB_OUTPUT
//   node ai-review-gate.mjs gate      -> exits 1 when the PR must not merge yet
//
// The AI's comments never decide the check. This script does, from the structured
// result and the tier, using one rule: only a `B-` finding marked `blocking` on a
// sensitive-tier PR blocks, and a sensitive PR that couldn't be reviewed blocks too.

import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const OVERRIDE_LABEL = 'ai-override';

/** Pure decision, unit-tested in ai-review-gate.test.mjs. */
export function decide({ tier, tooBig, override, reviewOutcome, findingsJson }) {
  if (override) return { pass: true, reason: 'overridden by a listed approver (see log)' };

  const sensitive = tier === 'sensitive';
  if (tooBig) {
    return sensitive
      ? { pass: false, reason: 'diff too big to review on sensitive paths: split the PR' }
      : { pass: true, reason: 'diff too big, AI review skipped (advice only on this tier)' };
  }

  let findings = null;
  try {
    findings = JSON.parse(findingsJson || 'null')?.findings ?? null;
  } catch {
    findings = null;
  }
  if (reviewOutcome !== 'success' || !Array.isArray(findings)) {
    return sensitive
      ? { pass: false, reason: 'AI review did not complete on sensitive paths: re-run, or a human reviews and overrides' }
      : { pass: true, reason: 'AI review did not complete (advice only on this tier)' };
  }

  const blocking = findings.filter((f) => f.severity === 'blocking' && /^B-\d{2}$/.test(f.rule_id));
  if (sensitive && blocking.length > 0) {
    const list = blocking.map((f) => `${f.rule_id} ${f.path}:${f.line ?? '?'} ${f.summary}`).join('\n  ');
    return { pass: false, reason: `${blocking.length} blocking finding(s):\n  ${list}` };
  }
  return { pass: true, reason: `${findings.length} finding(s), none blocking on tier ${tier}` };
}

function gh(args) {
  return execFileSync('gh', args, { encoding: 'utf8' });
}

/** Valid only if a listed approver added the label and wrote "ai-override: <reason>". */
function checkOverride() {
  const repo = process.env.GITHUB_REPOSITORY;
  const pr = process.env.PR;
  const approvers = (process.env.OVERRIDERS || '').split(',').map((s) => s.trim()).filter(Boolean);

  const labels = JSON.parse(gh(['pr', 'view', pr, '--json', 'labels'])).labels.map((l) => l.name);
  if (!labels.includes(OVERRIDE_LABEL)) return false;

  const events = JSON.parse(gh(['api', '--paginate', '--slurp', `repos/${repo}/issues/${pr}/events`])).flat();
  const added = events.filter((e) => e.event === 'labeled' && e.label?.name === OVERRIDE_LABEL).at(-1);
  const who = added?.actor?.login;
  if (!who || !approvers.includes(who)) {
    console.log(`::warning::${OVERRIDE_LABEL} label ignored: added by ${who ?? 'unknown'}, who isn't a listed approver`);
    return false;
  }

  const comments = JSON.parse(gh(['api', '--paginate', '--slurp', `repos/${repo}/issues/${pr}/comments`])).flat();
  const reason = comments
    .filter((c) => c.user?.login === who)
    .map((c) => c.body.match(/ai-override:\s*(\S.*)/i)?.[1])
    .filter(Boolean)
    .at(-1);
  if (!reason) {
    console.log(`::warning::${OVERRIDE_LABEL} label ignored: ${who} hasn't written "ai-override: <reason>"`);
    return false;
  }
  console.log(`AI review overridden by ${who}. Reason: ${reason}`);
  return true;
}

function main(mode) {
  if (mode === 'override') {
    appendFileSync(process.env.GITHUB_OUTPUT, `override=${checkOverride()}\n`);
    return;
  }
  if (mode === 'gate') {
    const result = decide({
      tier: process.env.TIER,
      tooBig: process.env.TOO_BIG === 'true',
      override: process.env.OVERRIDE === 'true',
      reviewOutcome: process.env.REVIEW_OUTCOME,
      findingsJson: process.env.FINDINGS,
    });
    const line = `${result.pass ? 'PASS' : 'FAIL'}: ${result.reason}`;
    console.log(line);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### AI review gate\n\n${line}\n`);
    process.exitCode = result.pass ? 0 : 1;
    return;
  }
  console.error('usage: ai-review-gate.mjs override|gate');
  process.exitCode = 2;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv[2]);
