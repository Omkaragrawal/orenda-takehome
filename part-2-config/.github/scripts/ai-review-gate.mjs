#!/usr/bin/env node
// AI review gate. Runs from main (ai-review.yml uses pull_request_target).
//
//   node ai-review-gate.mjs override  -> writes override=true|false to $GITHUB_OUTPUT
//   node ai-review-gate.mjs gate      -> exits 1 when the PR must not merge yet
//
// The AI's comments never decide the check. This script does, from the structured result
// and the tier: only a valid `B-` finding marked `blocking` on a sensitive PR blocks, and a
// sensitive PR that couldn't be reviewed blocks too.

import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const OVERRIDE_LABEL = 'ai-override';
const RULE_ID = /^(B-(0[1-9]|1[0-2])|A-0[1-7])$/; // the rules REVIEW.md defines
const SEVERITY = new Set(['blocking', 'advisory']);

/** A finding is usable only if every field REVIEW.md asks for is present and well-formed. */
export function validFinding(f) {
  return (
    f !== null && typeof f === 'object' &&
    typeof f.rule_id === 'string' && RULE_ID.test(f.rule_id) &&
    SEVERITY.has(f.severity) &&
    typeof f.path === 'string' && f.path.length > 0 &&
    typeof f.summary === 'string' && f.summary.length > 0 &&
    typeof f.failure_case === 'string' && f.failure_case.length > 0 &&
    (f.line === undefined || Number.isInteger(f.line))
  );
}

/** Pure decision, unit-tested in ai-review-gate.test.mjs. */
export function decide({ tier, tooBig, unsafe, override, reviewOutcome, findingsJson }) {
  if (override) return { pass: true, reason: 'overridden by a listed approver for this commit (see log)' };

  const sensitive = tier === 'sensitive';
  const notReviewed = (why) =>
    sensitive
      ? { pass: false, reason: `${why} on sensitive paths: a human reviews, then a listed approver overrides` }
      : { pass: true, reason: `${why} (advice only on this tier)`, warn: true };

  if (unsafe) return notReviewed('the diff holds a secret or looks like personal data, so it was not sent to the AI');
  if (tooBig) return notReviewed('diff too big for the AI review: split the PR');

  let findings = null;
  try {
    findings = JSON.parse(findingsJson || 'null')?.findings ?? null;
  } catch {
    findings = null;
  }
  if (reviewOutcome !== 'success' || !Array.isArray(findings)) return notReviewed('AI review did not complete');
  if (!findings.every(validFinding)) return notReviewed('AI review returned a malformed result');

  const blocking = findings.filter((f) => f.severity === 'blocking' && f.rule_id.startsWith('B-'));
  if (sensitive && blocking.length > 0) {
    const list = blocking.map((f) => `${f.rule_id} ${f.path}:${f.line ?? '?'} ${f.summary}`).join('\n  ');
    return { pass: false, reason: `${blocking.length} blocking finding(s):\n  ${list}` };
  }
  return { pass: true, reason: `${findings.length} finding(s), none blocking on tier ${tier}` };
}

/** "ai-override <sha7>: <reason>" — valid only for the commit it names. */
export function overrideReason(body, headSha) {
  const m = body.match(/ai-override\s+([0-9a-f]{7,40})\s*:\s*(\S.*)/i);
  if (!m) return null;
  return headSha.toLowerCase().startsWith(m[1].toLowerCase()) ? m[2].trim() : null;
}

function gh(args) {
  return execFileSync('gh', args, { encoding: 'utf8' });
}

/** Valid only if a listed approver added the label and wrote a reason naming the current head commit. */
function checkOverride() {
  const repo = process.env.GITHUB_REPOSITORY;
  const pr = process.env.PR;
  const head = process.env.HEAD_SHA ?? '';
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
    .map((c) => overrideReason(c.body ?? '', head))
    .filter(Boolean)
    .at(-1);
  if (!reason) {
    console.log(`::warning::${OVERRIDE_LABEL} label ignored: ${who} hasn't written "ai-override ${head.slice(0, 7)}: <reason>" for this commit`);
    return false;
  }
  console.log(`AI review overridden by ${who} for ${head.slice(0, 7)}. Reason: ${reason}`);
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
      unsafe: process.env.UNSAFE === 'true',
      override: process.env.OVERRIDE === 'true',
      reviewOutcome: process.env.REVIEW_OUTCOME,
      findingsJson: process.env.FINDINGS,
    });
    const line = `${result.pass ? 'PASS' : 'FAIL'}: ${result.reason}`;
    console.log(result.warn ? `::warning::${line}` : line);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### AI review gate\n\n${line}\n`);
    process.exitCode = result.pass ? 0 : 1;
    return;
  }
  console.error('usage: ai-review-gate.mjs override|gate');
  process.exitCode = 2;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv[2]);
