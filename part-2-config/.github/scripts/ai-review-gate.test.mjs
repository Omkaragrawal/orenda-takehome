// Run: node --test .github/scripts/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide } from './ai-review-gate.mjs';

const ok = (findings) => ({ reviewOutcome: 'success', findingsJson: JSON.stringify({ findings }) });
const b04 = { rule_id: 'B-04', severity: 'blocking', path: 'app/modules/money/x.ts', line: 3, summary: 's', failure_case: 'c' };

test('blocking B- finding on a sensitive PR fails', () => {
  assert.equal(decide({ tier: 'sensitive', ...ok([b04]) }).pass, false);
});

test('the same finding on a standard PR is advice only', () => {
  assert.equal(decide({ tier: 'standard', ...ok([b04]) }).pass, true);
});

test('an A- rule marked blocking never blocks', () => {
  assert.equal(decide({ tier: 'sensitive', ...ok([{ ...b04, rule_id: 'A-01' }]) }).pass, true);
});

test('a sensitive PR that was not reviewed fails, a standard one passes', () => {
  const failed = { reviewOutcome: 'failure', findingsJson: '' };
  assert.equal(decide({ tier: 'sensitive', ...failed }).pass, false);
  assert.equal(decide({ tier: 'standard', ...failed }).pass, true);
});

test('a skipped review (fork PR) leaves no findings and fails on sensitive paths', () => {
  assert.equal(decide({ tier: 'sensitive', reviewOutcome: 'success', findingsJson: '' }).pass, false);
});

test('a too-big sensitive diff fails; an override passes', () => {
  assert.equal(decide({ tier: 'sensitive', tooBig: true }).pass, false);
  assert.equal(decide({ tier: 'sensitive', tooBig: true, override: true }).pass, true);
});

test('malformed output is treated as not reviewed', () => {
  assert.equal(decide({ tier: 'sensitive', reviewOutcome: 'success', findingsJson: '{not json' }).pass, false);
});
