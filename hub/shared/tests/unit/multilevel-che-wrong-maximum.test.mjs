// multilevel-ma/che-engine.js must reach the highest maximum even when the likelihood dips just above tau2 = 0 and rises further out
// (pc2 case 123: 27 effects, 7 studies, CE, ML, rho 0.9). metafor 4.8 rma.mv: tau2 3.4807, mu 2.4916, logLik -203.4140.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const app = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'multilevel-ma');
const E = createRequire(import.meta.url)(join(app, 'che-engine.js'));
const L = readFileSync(join(app, 'validate', 'che-case123.csv'), 'utf8').trim().split(/\r?\n/).slice(1).map((l) => l.split(','));
const rows = L.map((p) => ({ cluster: p[0], y: Number(p[1]), v: Number(p[2]) }));

test('case 123, CE, ML, rho 0.9: the fit is metafor\'s maximum, not the boundary', () => {
  const f = E.fit(rows, { model: 'CE', method: 'ML', rho: 0.9 });
  assert.equal(rows.length, 27);
  assert.ok(Math.abs(f.tau2 - 3.4807) < 5e-4, 'tau2 ' + f.tau2);
  assert.ok(Math.abs(f.mu - 2.4916) < 5e-4, 'mu ' + f.mu);
  assert.ok(Math.abs(f.logLik - -203.4140) < 5e-4, 'logLik ' + f.logLik);
});

test('case 123: the fit is never below a dense grid maximum, for ML and REML, rho 0.9 and 0.6', () => {
  for (const method of ['ML', 'REML']) for (const rho of [0.9, 0.6]) {
    const f = E.fit(rows, { model: 'CE', method, rho });
    let best = -Infinity;
    for (let i = 0; i <= 600; i++) { const e = E._evaluate(rows, rho, i * 0.02, 0, method); if (e && e.ll > best) best = e.ll; }
    assert.ok(f.logLik >= best - 1e-9, method + ' rho ' + rho + ': page ' + f.logLik + ' below grid ' + best);
  }
});
