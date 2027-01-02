// quantile-ma "Pooling medians", confidence-distribution method (port of metamedian 1.2.2 cd()).
// Two things metamedian does silently, which the page copies on purpose and must now say on screen:
//  1. A study with a median and both quartiles (C5) gets its variance from the ranks round(n/4) and round(3n/4).
//     R's round() rounds a half to the even number, so for n = 4m + 2 the two ranks move in opposite directions:
//     n = 10 uses ranks 2 and 8, n = 14 uses ranks 4 and 10. The standard error is then IQR/sqrt(n) times 5/6
//     (n = 10) or 7/6 (n = 14): a study of 14 gets a LARGER standard error than the same study with 10.
//     With a half rounded up the standard error is IQR/sqrt(n) for every n = 4m + 2.
//     metamedian 1.2.2 (CRAN source, R 4.5.1): cd(q1 = 2, med = 3, q3 = 5, n = 10 / 12 / 14 / 16, pool_studies = FALSE)$sei
//     = 0.790569 / 0.866025 / 0.935414 / 0.750000.
//  2. A study that reports a mean and SD as well as a median with quartiles is pooled by its mean (C4 is tested
//     before C5 in get.scenario.cd); the reported median is not used.
// The numbers stay metamedian's. Each case gets a note, and the half-rank note gives the pooled median with halves
// rounded up, so the reader sees how far the result moves.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const E = require(path.join(root, 'quantile-ma', 'pool-medians.js'));
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} vs ${b}`);

const HALF = [
  { label: 'A', med: 3, q1: 2, q3: 5, n: 10 },
  { label: 'B', med: 4, q1: 2.5, q3: 6, n: 14 },
  { label: 'C', med: 3.5, q1: 2, q3: 6, n: 40 },
  { label: 'D', med: 5, q1: 3, q3: 8, n: 22 }];

test('the study values are still metamedian\'s (R round half to even): sei for n = 10, 12, 14, 16', () => {
  const sei = [10, 12, 14, 16].map((n) => Math.sqrt(E.cdStudy({ med: 3, q1: 2, q3: 5, n }).vi));
  [0.790569, 0.866025, 0.935414, 0.75].forEach((v, i) => near(sei[i], v, 2e-6));
  assert.ok(sei[2] > sei[0], 'as in R, the study with n = 14 has a larger standard error than the one with n = 10');
});

test('cd: studies whose quartile ranks end in .5 are named in a note, with the pooled median for halves rounded up', () => {
  const r = E.analyse(HALF, { method: 'cd', cdModel: 'RE', level: 0.95 });
  const ref = E.cd(HALF, 'RE', 0.95);
  near(r.est, ref.est, 1e-12); near(r.lb, ref.lb, 1e-12); near(r.ub, ref.ub, 1e-12);      // shown values unchanged
  assert.ok(r.halfRank, 'analysis carries halfRank');
  assert.deepEqual(Array.from(r.halfRank.studies, (s) => s.label), ['A', 'B', 'D']);
  const a = r.halfRank.studies[0];
  near(a.se, 0.790569, 2e-6); near(a.seHalfUp, 3 / Math.sqrt(10), 1e-12);
  near(r.halfRank.studies[1].seHalfUp, 3.5 / Math.sqrt(14), 1e-12);
  assert.ok(Number.isFinite(r.halfRank.est) && r.halfRank.est !== r.est, 'the half-up pooled median differs here');
  const note = r.notes.find((t) => /round/i.test(t) && /half/i.test(t));
  assert.ok(note, 'a note about rounding of the quartile ranks: ' + JSON.stringify(r.notes));
  assert.match(note, /A/); assert.match(note, /B/); assert.match(note, /D/);
  assert.match(note, /metamedian/);
  assert.match(E.csv(r), /round/i, 'the CSV export carries the note');
});

test('cd: no rounding note when no study has n = 4m + 2', () => {
  const rows = [{ med: 3, q1: 2, q3: 5, n: 12 }, { med: 4, q1: 2.5, q3: 6, n: 16 }, { med: 3.5, q1: 2, q3: 6, n: 41 }];
  const r = E.analyse(rows, { method: 'cd' });
  assert.equal(r.halfRank, null);
  assert.ok(!r.notes.some((t) => /half/i.test(t)), JSON.stringify(r.notes));
});

test('cd: a study with mean and SD as well as median and quartiles is pooled by its mean, and the page says so', () => {
  const rows = [
    { label: 'Both', med: 3, q1: 2, q3: 5, n: 50, mean: 4.4, sd: 3.9 },
    { label: 'Median only', med: 5, q1: 3, q3: 9, n: 80 },
    { label: 'Mean only', mean: 4, sd: 2, n: 60 }];
  assert.equal(E.cdScenario(rows[0]), 'C4');
  const r = E.analyse(rows, { method: 'cd' });
  assert.equal(r.yi[0], 4.4, 'value used is the mean, as metamedian');
  assert.deepEqual(Array.from(r.meanOverMedian), ['Both']);
  const note = r.notes.find((t) => /mean/i.test(t) && /median/i.test(t) && /Both/.test(t));
  assert.ok(note, JSON.stringify(r.notes));
  assert.ok(!/Mean only/.test(note) && !/Median only/.test(note));
  const none = E.analyse(rows.slice(1).concat([{ med: 4, q1: 3, q3: 6, n: 30 }]), { method: 'cd' });
  assert.equal(none.meanOverMedian.length, 0);
});
