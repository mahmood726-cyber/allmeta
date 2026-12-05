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
