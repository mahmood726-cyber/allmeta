import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../../../../shared/metaplus.js');
// Synthetic eight-study page example, with Study F changed to 0.74.
const y = [.10, .30, .50, -.20, .45, .74, .25, .35];
const se = [.20, .15, .25, .30, .20, .20, .18, .22];

test('bootstrap observed LR, simulated LRs, and p value survive a change of units', () => {
  const runs = [1, 100].map(scale => {
    const yy = y.map(v => v * scale), ss = se.map(v => v * scale);
    const m = M.fit(yy, ss, { random: 'mixture' });
    return { lr: 2 * (m.ll - M.fit(yy, ss).ll), ...M.testOutliers(m, 99, 1) };
  });
  console.log('bootstrap units:', runs.map(({ lr, observed, p }) => ({ lr, observed, p })));
  for (const r of runs) {
    assert.ok(Math.abs(r.lr - .002018205) < 1e-6, 'independent base-R mixture LR from review');
    assert.ok(Math.abs(r.observed - r.lr) < 1e-6, `observed LR ${r.observed} vs fitted LR ${r.lr}`);
    assert.equal(r.p, .09);
    assert.ok(r.sims.every(Number.isFinite), 'all bootstrap fits succeeded');
  }
  runs[0].sims.forEach((v, i) => assert.ok(Math.abs(v - runs[1].sims[i]) < 1e-6, `simulation ${i}`));
});
