// [B4] C15 review: baker2009 under UMIE (uncentred year) was refused by origin/main and is refused by
// netmeta::netmetareg (metafor: min eigenvalue of X'X 4.1e-8 <= its absolute evtol 1e-7), and is fitted after C15.
// The design is NOT rank-deficient: exact rational elimination gives rank 18/18, R qr() rank 18 at tol 1e-12; it is
// ill-conditioned (singular-value ratio 2.9e-8, because the year varies by ~5e-4 of its origin). Reference:
// tests/fixtures/b4-nma-metareg-baker2009-umie-reference.R (QR of the whitened design; no normal equations).
// metafor rma.mv with only evtol relaxed to 1e-10 agrees with the page to 4.5e-8 (FE) and 1.8e-8 (ML).
// The tolerance 1e-6 is the conditioning (3e-8 x margin), not looseness: the page and R agree to 3.4e-8.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../../../../', import.meta.url);
const require = createRequire(import.meta.url);
const NMR = require(process.env.B4_NMR_ENGINE || fileURLToPath(new URL('shared/nma-meta-regression.js', root)));
const fx = JSON.parse(readFileSync(new URL('tests/fixtures/b4-nma-metareg-baker2009-umie.json', root), 'utf8'));
const rows = fx.rows.map(r => ({ ...r, yi: r.yi ?? NaN, sei: r.sei ?? NaN, covariate: r.covariate ?? NaN }));
const rel = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.abs(b));

test('baker2009 UMIE: the reference design is full rank but ill-conditioned (not refused for rank)', () => {
  const d = fx.reference.design;
  assert.equal(d.qr_rank_tol1e12, d.columns);
  assert.ok(d.sv_ratio > 1e-9 && d.sv_ratio < 1e-7, `singular-value ratio ${d.sv_ratio}`);
  assert.ok(d.metafor_min_eig_XtX < 1e-7, 'metafor refuses it only by its absolute eigenvalue threshold');
});

for (const method of ['FE', 'ML', 'REML']) {
  test(`baker2009 UMIE ${method}: page matches the R reference (slopes, effects at covariate 0, SEs, tau2)`, () => {
    const f = NMR.fit(rows, fx.treatments, { method, model: 'umie' });
    const r = fx.reference[method];
    if (r.tau2 === 0) assert.ok(f.tau2 < 1e-10, `tau2 ${f.tau2}`); else assert.ok(rel(f.tau2, r.tau2) < 1e-6);
    for (const k of fx.design.slopeKeys) {
      assert.ok(rel(f.gamma[k].estimate, r.slope[k]) < 1e-6, `slope ${k}: ${f.gamma[k].estimate} vs ${r.slope[k]}`);
      assert.ok(rel(f.gamma[k].se, r.slope_se[k]) < 1e-6, `slope SE ${k}`);
    }
    for (const t of fx.treatments.slice(1)) {
      assert.ok(rel(f.d0[t].estimate, r.d0[t]) < 1e-6, `effect ${t} at covariate 0`);
      assert.ok(rel(f.d0[t].se, r.d0_se[t]) < 1e-6, `effect SE ${t} at covariate 0`);
    }
  });
}

test('a genuinely rank-deficient UMIE design is still refused (covariate constant: slope = year x effect column)', () => {
  const mk = dx => [1, 2, 3, 4].map(i => ({ studyId: 'S' + i, trtA: 'A', trtB: 'B', yi: 0.1 * i, sei: 0.2, covariate: 2001 + (i > 2 ? dx : 0) }));
  for (const assumption of ['independent', 'common'])
    assert.throws(() => NMR.fit(mk(0), ['A', 'B'], { method: 'REML', model: 'umie', assumption }), /not identifiable/);
  assert.throws(() => NMR.fit(mk(1e-9), ['A', 'B'], { method: 'REML', model: 'umie' }), /not identifiable/,
    'constant up to 1e-9 of 2001 (~4e5 ulp): still refused, as on main');
});
