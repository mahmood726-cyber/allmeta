// Snapshot diff: "Δ%" divided the change by the larger of the two values, so an effect that doubled
// from the baseline (0.1 -> 0.2) read +50% and a tenfold rise read +90%. It is now a percentage of A,
// the baseline. The "max Δ" figure also left out every change inside the studies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const D = createRequire(import.meta.url)('../../../../shared/snapshot-diff.js');
const pct = (a, b) => D.diffJson({ effect: a }, { effect: b }).fields[0].relPct;
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-9, `${x} vs ${y}`);

test('the percentage is of the baseline, up and down', () => {
  near(pct(0.1, 0.2), 100);
  near(pct(1, 10), 900);
  near(pct(0.2, 0.1), -50);
  near(pct(-0.3, 0.3), 200);
  near(pct(-0.2, -0.3), -50);
});

test('a change from 0 has no percentage', () => {
  const d = D.diffJson({ tau2: 0 }, { tau2: 0.05 });
  assert.match(D.renderHtml(d), /from 0/);
  assert.doesNotMatch(D.renderHtml(d), /100/);
  assert.equal(d.summary.maxRelPct, 0);
});

test('the largest change counts the studies too', () => {
  const s = est => ({ effect: 1, studies: [{ label: 'A', est, se: 0.1 }, { label: 'B', est: 1, se: 0.1 }] });
  near(D.diffJson(s(0.2), s(0.5)).summary.maxRelPct, 150);
});
