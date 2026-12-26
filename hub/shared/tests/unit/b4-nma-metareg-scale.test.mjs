// [B4] C15: shared/nma-meta-regression.js (the nma-meta-reg page engine) was not equivariant to the unit of the
// effect or of the covariate:
//   - effects and SEs x 1e-6 / x 1e-8: the REML stop rule had an absolute floor (1e-14 * max(1, tau2)), larger than
//     tau2 itself, so scoring stopped at the coarse grid and reported convergence with tau2 70% off, slope SE 7% off;
//   - covariate x 1e-6 / x 1e6: the identifiability check compared X'X pivots across columns in different units, so
//     identifiable slopes were refused as "not identifiable".
// Reference: tests/fixtures/b4-nma-metareg-scale-reference.R -> .json (base R score root + GLS; cross-checked with
// metafor rma.mv on the network design and netmeta netmetareg). R's own rma.mv optimiser has both defects (tau2 = 0
// at x 1e-6 and x 1e-8; covariate x 1e-6 refused), so the base-R reference is used, and it is itself checked to be
// equivariant (r_vs_mapped_max_rel).
// B4_NMR_ENGINE may name another engine file (absolute path), e.g. the origin/main engine, to show the failure there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../../../../', import.meta.url);
const require = createRequire(import.meta.url);
const ref = JSON.parse(readFileSync(new URL('tests/fixtures/b4-nma-metareg-scale-reference.json', root), 'utf8'));
const NMR = require(process.env.B4_NMR_ENGINE || fileURLToPath(new URL('shared/nma-meta-regression.js', root)));
const D = ref.data;
const rel = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.abs(b));

test('the reference itself is equivariant (base R at every scale = its x 1 fit mapped)', () => {
  for (const c of Object.values(ref.cases)) assert.ok(c.r_vs_mapped_max_rel < 1e-12, `${c.method} ${c.name}: ${c.r_vs_mapped_max_rel}`);
  // and agrees with netmeta::netmetareg at x 1 (netmetareg's own optimiser: 1e-7 on tau2)
  const r = ref.cases['REML effects_x1'].r, n = ref.netmetareg_x1_REML;
  assert.ok(rel(n.tau2, r.tau2) < 1e-7 && rel(n.se_gC, r.se_gC) < 1e-8 && rel(n.gC, r.gC) < 1e-8);
});

for (const c of Object.values(ref.cases)) {
  test(`${c.method} ${c.name}: tau2, slopes and slope SEs match R (relative 1e-9), converged`, () => {
    const rows = D.yi.map((yi, i) => ({ studyId: D.study[i], trtA: D.trtA[i], trtB: D.trtB[i],
      yi: yi * c.ce, sei: D.sei[i] * c.ce, covariate: D.x[i] * c.cx }));
    const f = NMR.fit(rows, ['A', 'B', 'C'], { method: c.method });
    assert.equal(f.converged, true, 'converged');
    if (c.r.tau2 === 0) assert.equal(f.tau2, 0, `tau2 ${f.tau2}, R 0`);
    else assert.ok(rel(f.tau2, c.r.tau2) <= 1e-9, `tau2 ${f.tau2} vs R ${c.r.tau2} (relative ${rel(f.tau2, c.r.tau2)})`);
    for (const t of ['B', 'C']) {
      assert.ok(rel(f.gamma[t].estimate, c.r['g' + t]) <= 1e-9, `slope ${t}: ${f.gamma[t].estimate} vs R ${c.r['g' + t]}`);
      assert.ok(rel(f.gamma[t].se, c.r['se_g' + t]) <= 1e-9, `slope SE ${t}: ${f.gamma[t].se} vs R ${c.r['se_g' + t]}`);
      assert.ok(rel(f.beta_at_mean[t].estimate, c.r['d' + t]) <= 1e-9, `effect ${t} at x-bar`);
      assert.ok(rel(f.beta_at_mean[t].se, c.r['se_d' + t]) <= 1e-9, `effect SE ${t} at x-bar`);
    }
  });
}

// Review of PR #829 (Codex): the centring-rounding guard must not refuse a covariate whose variation is small
// relative to its origin but exactly representable. Translation: covariate + 1e12 is the same model.
test('a covariate far from 0 with exactly representable variation is fitted (1e12 -+ 1), not refused', () => {
  const rows = [[1e12 - 1, -0.2], [1e12 + 1, 0.3], [1e12 - 1, -0.1], [1e12 + 1, 0.4]].map(([covariate, yi], i) =>
    ({ studyId: 'S' + i, trtA: 'A', trtB: 'B', covariate, yi, sei: 0.1 }));
  const f = NMR.fit(rows, ['A', 'B'], { method: 'FE' });
  assert.ok(Math.abs(f.gamma.B.estimate - 0.25) < 1e-12, `slope ${f.gamma.B.estimate}`);
});
for (const method of ['REML', 'ML', 'FE']) {
  test(`${method}: covariate + 1e12 (translation) leaves slopes, SEs and tau2 unchanged`, () => {
    const rows = s => D.yi.map((yi, i) => ({ studyId: D.study[i], trtA: D.trtA[i], trtB: D.trtB[i], yi, sei: D.sei[i], covariate: D.x[i] + s }));
    const a = NMR.fit(rows(0), ['A', 'B', 'C'], { method }), b = NMR.fit(rows(1e12), ['A', 'B', 'C'], { method });
    if (a.tau2 === 0) assert.equal(b.tau2, 0); else assert.ok(rel(b.tau2, a.tau2) < 1e-6, `tau2 ${b.tau2} vs ${a.tau2}`);
    for (const t of ['B', 'C']) {
      assert.ok(rel(b.gamma[t].estimate, a.gamma[t].estimate) < 1e-6, 'slope ' + t);
      assert.ok(rel(b.gamma[t].se, a.gamma[t].se) < 1e-6, 'slope SE ' + t);
    }
  });
}

// Review round 2 of PR #829 (Codex): at 1e14 -+ 1 the variation is 64 ulp, so any ulp-ratio guard refuses it at
// some offset. Requirement: nothing main fitted is newly refused. Main fitted this (X'X = diag(4, 4)).
for (const method of ['FE', 'REML', 'ML']) {
  test(`${method}: covariates 1e14 + [-1,-1,1,1] (fitted by main) are still fitted`, () => {
    const rows = [[-1, -2], [-1, 2], [1, -2], [1, 2]].map(([dx, yi], i) =>
      ({ studyId: 'S' + i, trtA: 'A', trtB: 'B', covariate: 1e14 + dx, yi, sei: 1 }));
    const f = NMR.fit(rows, ['A', 'B'], { method });
    assert.ok(Math.abs(f.gamma.B.estimate) < 1e-9, `slope ${f.gamma.B.estimate}`);
  });
}
