// multi-outcome-nma (shared/multi-outcome-nma.js) against R. Fixture: multi-outcome-nma-r-validation.json, written by
// multi-outcome-nma-r-validation.R: 72 seeded networks (3-5 treatments, 2 or 3 outcomes, 7-18 studies, some with
// three arms, up to 30% of outcomes missing, effects of order 1e-3 to 1e8, six built so that the pairwise correlations
// need the nearest-correlation-matrix repair). No R package fits the page's closed-form
// model, so the reference is an independent R implementation of each step (generalised DL per outcome, residual
// correlation, Matrix::nearPD, GLS on the observed rows; the GLS also by metafor::rma.mv; tau2 also by netmeta on a
// subset).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const M = require('../../../../shared/multi-outcome-nma.js');
const FX = JSON.parse(readFileSync(new URL('./multi-outcome-nma-r-validation.json', import.meta.url), 'utf8'));
const stats = { tau2: 0, netmeta_tau2: 0, rho: 0, beta: 0, se: 0 };
const bump = (k, v) => { if (v > stats[k]) stats[k] = v; };

function studiesOf(c) {
  const by = new Map();
  for (const r of c.rows) {
    if (!by.has(r.study)) by.set(r.study, { id: r.study, contrasts: [] });
    by.get(r.study).contrasts.push({ trtA: r.tA, trtB: r.tB, outcomes: r.y.map((y, k) => (y === null ? null : { yi: y, sei: r.se[k] })) });
  }
  return [...by.values()];
}

test('multi-outcome-nma fixture', () => {
  assert.equal(FX.cases.length, 72);
  assert.ok(FX.cases.some(c => c.repaired), 'a case that needs the nearest correlation matrix');
  assert.ok(FX.cases.filter(c => c.rows.some(r => r.y.includes(null))).length > 20, 'cases with missing outcomes');
});

test('multi-outcome-nma: tau2 per outcome, between-outcome correlation, estimates and SEs equal the R reference', () => {
  for (const c of FX.cases) {
    const f = M.fit(studiesOf(c), c.treatments, { K: c.K });
    assert.ok(f.ok, `${c.id}: ${f.error}`);
    const s2 = c.scale * c.scale;
    for (let k = 0; k < c.K; k++) {
      const t2 = f.taus[k] * f.taus[k];
      const d = Math.abs(t2 - c.tau2[k]) / Math.max(c.tau2[k], s2 * 1e-6); bump('tau2', d);
      assert.ok(d < 1e-7, `${c.id} tau2[${k}] ${t2} vs R ${c.tau2[k]}`);
      if (c.netmeta_tau2[k] !== null) {
        const dn = Math.abs(t2 - c.netmeta_tau2[k]) / Math.max(c.netmeta_tau2[k], s2 * 1e-6); bump('netmeta_tau2', dn);
        // 1e-6: netmeta's own tau2 is good to about 1e-7 relative on large scales (M20, effects of order 1e6: netmeta
        // 214955093790.5, the formula written out in R and the page both 214955070955.9)
        assert.ok(dn < 1e-6, `${c.id} tau2[${k}] ${t2} vs netmeta ${c.netmeta_tau2[k]}`);
      }
      for (let j = 0; j < c.K; j++) {
        const ds = Math.abs(f.Sigma_RE_outcomes[k][j] - c.Sigma[k][j]) / (s2 * 1e-2); bump('rho', ds);
        assert.ok(ds < 1e-6, `${c.id} Sigma[${k}][${j}] ${f.Sigma_RE_outcomes[k][j]} vs R ${c.Sigma[k][j]}`);
      }
    }
    c.beta.forEach((b, i) => {
      const d1 = Math.abs(f.beta[i] - b) / Math.max(Math.abs(b), c.scale * 1e-2), d2 = Math.abs(Math.sqrt(f.cov[i][i]) - c.se[i]) / c.se[i];
      bump('beta', d1); bump('se', d2);
      assert.ok(d1 < 1e-7 && d2 < 1e-7, `${c.id} beta[${i}] ${f.beta[i]} (SE ${Math.sqrt(f.cov[i][i])}) vs R ${b} (SE ${c.se[i]})`);
    });
  }
});

// Named regressions for the two faults this check found. Before the fix the engine (1) kept an outcome a row does not
// report in the fit as y = 0 with variance 1e10, which counts as data once the real variances are that large, and
// (2) called a matrix singular when a pivot was below 1e-14 in absolute terms, so a connected network with large
// standard errors was refused. Both show as a result that changes when the units change.
test('multi-outcome-nma: the result does not depend on the units, with outcomes missing', () => {
  const c = FX.cases.find(x => x.scale === 1 && !x.repaired && x.rows.some(r => r.y.includes(null)));
  const base = M.fit(studiesOf(c), c.treatments, { K: c.K });
  assert.ok(base.ok, base.error);
  for (const m of [1e-6, 1e3, 1e6, 1e9]) {
    const scaled = { ...c, rows: c.rows.map(r => ({ ...r, y: r.y.map(v => (v === null ? null : v * m)), se: r.se.map(v => (v === null ? null : v * m)) })) };
    const f = M.fit(studiesOf(scaled), c.treatments, { K: c.K });
    assert.ok(f.ok, `x${m}: ${f.error}`);
    base.beta.forEach((b, i) => {
      assert.ok(Math.abs(f.beta[i] / m - b) < 1e-8 * Math.max(1, Math.abs(b)), `x${m} beta[${i}] ${f.beta[i] / m} vs ${b}`);
      assert.ok(Math.abs(Math.sqrt(f.cov[i][i]) / m - Math.sqrt(base.cov[i][i])) < 1e-8, `x${m} se[${i}]`);
    });
    base.taus.forEach((t, k) => assert.ok(Math.abs(f.taus[k] / m - t) < 1e-8, `x${m} tau[${k}] ${f.taus[k] / m} vs ${t}`));
  }
});

test('multi-outcome-nma: largest differences (printed for the record)', () => {
  console.log('multi-outcome-nma max relative differences vs R:', JSON.stringify(stats));
});
