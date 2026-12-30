// Copas page and HTA Copas (shared/copas-core.js, the metasens::copas port) against the fault classes found in
// publication-bias R packages (metasens 1.5-3, weightr, puniform, PublicationBias). PINS: what the engine does
// today on fresh inputs, class by class. "Avoided" = does not show these specific faults on the tested inputs.
//
//   P1  unit of the data: the engine SHARES metasens's dependence on the unit. Pinned here as equality with
//       metasens at each unit (R reference below), so a change is seen. Visible note: open draft #1616.
//   P2  row order                         avoided (exact to 1e-12)
//   P3  rows with a missing effect or SE  avoided: same fit as with the rows deleted (metasens: copas() uses
//       studies that meta marks excluded; the page has no exclude switch)
//   P6  direction: mirrored data, automatic and explicit `left`   avoided (mirror exact)
//   P8  optimiser: selected adjusted estimate equals metasens on 8 fresh data sets and equals the estimate at
//       the multi-start maximum on all 8 (per-point fits do stop short; see #1313, #1625 and the draft on sim01)
//   P9  k = 2, equal SEs refused with a reason; k = 3, all effects equal, tiny SE, |z| = 500 give finite output
//   P10 CI level and sign.rsb honoured
//   P11 rho.bound honoured in every fit of the line
//   P15 implied number of unpublished studies = sum((1 - p_i)/p_i)
//
// References: rbug-pb-a-copas-reference.json, made by rbug-pb-a-copas-reference.R (metasens 1.5-3, meta 8.3-0,
// R 4.5.1 in webR) and rbug-pb-a-copas-multistart.gen.js (42 starts per point: L-BFGS-B, then Nelder-Mead).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const CC = createRequire(import.meta.url)(path.join(here, '../../../../shared/copas-core.js'));
const ref = JSON.parse(readFileSync(path.join(here, 'rbug-pb-a-copas-reference.json'), 'utf8'));
function pageFit(TE, se, extra) {
  const r = CC.metaforREML(TE, se);
  if (!r.converged) return { refused: 'reml-not-converged' };
  return CC.copas(Object.assign({ TE, seTE: se, TE_random: r.TE_random, seTE_random: r.seTE_random, tau: r.tau, ngrid: 20 }, extra || {}));
}
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-300, Math.abs(b));
const D = ref.cases[2];                       // s23, k = 18
const base = pageFit(D.TE, D.seTE);

test('P8: the adjusted estimate, SE, CI, p and N equal metasens on 8 fresh data sets', () => {
  for (const c of ref.cases) {
    const f = pageFit(c.TE, c.seTE), m = c.metasens;
    if (m.TE_adjust === null) { assert.ok(Number.isNaN(f.TE_adjust), c.id + ': withheld in R, withheld here'); continue; }
    assert.ok(rel(f.TE_adjust, m.TE_adjust) < 1e-9, `${c.id} estimate ${f.TE_adjust} vs ${m.TE_adjust}`);
    assert.ok(rel(f.seTE_adjust, m.seTE_adjust) < 1e-9, `${c.id} SE`);
    assert.ok(Math.abs(f.lower_adjust - m.lower) < 1e-9 && Math.abs(f.upper_adjust - m.upper) < 1e-9, `${c.id} CI`);
    assert.ok(Math.abs(f.pval_rsb_adj - m.pval_rsb_adj) < 1e-9, `${c.id} p`);
    assert.ok(Math.abs(f.N_unpubl_adj - m.N_unpubl_adj) < 1e-9, `${c.id} N`);
    assert.equal(f.TE_slope.length, m.TE_slope.length, `${c.id} points on the line`);
    f.TE_slope.forEach((v, i) => assert.ok(Math.abs(v - m.TE_slope[i]) < 1e-7, `${c.id} point ${i + 1}`));
  }
});

test('P8: the selected point is the one the multi-start maximum selects (8 of 8), estimate within 1e-6', () => {
  for (const c of ref.cases) {
    const f = pageFit(c.TE, c.seTE), g = c.multistart;
    assert.equal(f.sel_adj, g.sel, c.id);
    if (g.sel !== null) assert.ok(Math.abs(f.TE_adjust - g.TE_adjust) < 1e-6, `${c.id}: ${f.TE_adjust} vs ${g.TE_adjust}`);
  }
  // not a claim that every point is at its maximum: 7 three-parameter and 35 four-parameter fits stopped short (by more than 1e-6)
  assert.equal(ref.cases.reduce((a, c) => a + c.multistart.points_3par_short, 0), 7);
  assert.equal(ref.cases.reduce((a, c) => a + c.multistart.points_4par_short, 0), 35);
});

test('P1 (shared with metasens, pinned): the fit moves with the unit exactly as metasens does', () => {
  const u = ref.units;
  for (const m of u.metasens) {
    const f = pageFit(u.TE.map(x => x * m.c), u.seTE.map(x => x * m.c));
    if (m.error) { assert.equal(f.refused, 'reml-not-converged', 'R stops at this unit; so does the page'); continue; }
    assert.ok(rel(f.TE_adjust / m.c, m.adj_over_c) < 1e-10, `c = ${m.c} estimate`);
    assert.ok(rel(f.seTE_adjust / m.c, m.se_over_c) < 1e-10, `c = ${m.c} SE ${f.seTE_adjust / m.c}`);
    assert.ok(Math.abs(f.pval_rsb_adj - m.pval_rsb_adj) < 1e-9, `c = ${m.c} p`);
    assert.equal(f.n_orthogonal_points, m.npts, `c = ${m.c} points on the line`);
  }
  // the dependence itself: SE/c 0.03160 at c = 1e-4 against 0.03288 at c = 1; p 1 against 0.1365
  assert.ok(Math.abs(u.metasens[0].se_over_c / u.metasens[2].se_over_c - 1) > 0.03);
});

test('P2: shuffled rows give the same fit', () => {
  const idx = D.TE.map((_, i) => i).reverse(); idx.push(idx.splice(3, 1)[0]); idx.unshift(idx.splice(9, 1)[0]);
  const f = pageFit(idx.map(i => D.TE[i]), idx.map(i => D.seTE[i]));
  assert.ok(Math.abs(f.TE_adjust - base.TE_adjust) < 1e-12 && Math.abs(f.seTE_adjust - base.seTE_adjust) < 1e-12);
  assert.ok(Math.abs(f.pval_rsb_adj - base.pval_rsb_adj) < 1e-10); assert.equal(f.sel_adj, base.sel_adj);
});

test('P3: rows with a missing effect or SE are dropped and counted; the fit equals the fit without them', () => {
  const s = CC.metaforREML(D.TE, D.seTE);
  const f = CC.copas({ TE: D.TE.concat([NaN, 0.3, 7]), seTE: D.seTE.concat([0.1, NaN, Infinity]),
    TE_random: s.TE_random, seTE_random: s.seTE_random, tau: s.tau, ngrid: 20 });
  assert.equal(f.k, D.TE.length); assert.equal(f.dropped, 3);
  assert.equal(f.TE_adjust, base.TE_adjust); assert.equal(f.seTE_adjust, base.seTE_adjust);
  assert.equal(f.N_unpubl_adj, base.N_unpubl_adj);
});

test('P6: mirrored data mirror the fit, with the automatic side and with the side given', () => {
  const neg = D.TE.map(x => -x), m = pageFit(neg, D.seTE);
  assert.equal(m.left, !base.left);
  assert.equal(m.TE_adjust, -base.TE_adjust); assert.equal(m.seTE_adjust, base.seTE_adjust);
  assert.equal(m.lower_adjust, -base.upper_adjust); assert.equal(m.upper_adjust, -base.lower_adjust);
  assert.equal(m.pval_rsb_adj, base.pval_rsb_adj); assert.equal(m.N_unpubl_adj, base.N_unpubl_adj);
  m.TE_slope.forEach((v, i) => assert.ok(Math.abs(v + base.TE_slope[i]) < 1e-10));
  m.pval_rsb.forEach((v, i) => assert.ok(Math.abs(v - base.pval_rsb[i]) < 1e-10));
  for (const left of [true, false]) {
    const a = pageFit(D.TE, D.seTE, { left }), b = pageFit(neg, D.seTE, { left: !left });
    assert.equal(b.TE_adjust, -a.TE_adjust, 'left = ' + left); assert.equal(b.pval_rsb_adj, a.pval_rsb_adj);
  }
});

test('P9: extreme inputs are refused with a reason or give finite output', () => {
  assert.equal(pageFit([0.2, 0.5], [0.1, 0.2]).refused, 'k<3');
  assert.equal(pageFit([0.2, 0.5, 0.1, 0.3], [0.1, 0.1, 0.1, 0.1]).refused, 'seTE.min==seTE.max');
  assert.equal(pageFit([0.2, 0.5, 0.1, 0.3, 0.4], [0.1, 0.1, 0.1, 0.1, 0.1000001]).refused, 'seTE.near-degenerate');
  const fin = f => assert.ok(!f.refused && [f.TE_adjust, f.seTE_adjust, f.lower_adjust, f.upper_adjust, f.pval_rsb_adj].every(Number.isFinite), JSON.stringify([f.refused, f.TE_adjust, f.seTE_adjust]));
  fin(pageFit([0.2, 0.5, 0.1], [0.1, 0.2, 0.15]));                                             // k = 3
  fin(pageFit([0.3, 0.2, 0.4, 0.1, 0.25, 0.33], [1e-6, 0.2, 0.15, 0.3, 0.12, 0.25]));          // SE 1e-6
  fin(pageFit([50, 0.2, 0.4, 0.1, 0.25, 0.33], [0.1, 0.2, 0.15, 0.3, 0.12, 0.25]));            // z = 500
  fin(pageFit([0, 0, 0, 0, 0], [0.1, 0.2, 0.15, 0.3, 0.12]));                                  // effects exactly 0
  const eq = pageFit([0.3, 0.3, 0.3, 0.3, 0.3, 0.3], [0.1, 0.2, 0.15, 0.3, 0.12, 0.25]);       // all effects equal
  fin(eq); assert.equal(eq.warning, 'orthogonal-line.empty', 'flagged: the no-selection estimate only');
  assert.ok(Math.abs(eq.TE_adjust - 0.3) < 1e-9);
});

test('P10: the CI level and sign.rsb change what they should', () => {
  for (const lv of [0.9, 0.99]) {
    const f = pageFit(D.TE, D.seTE, { level_ma: lv }), z = CC.qnorm(1 - (1 - lv) / 2);
    assert.equal(f.TE_adjust, base.TE_adjust);
    assert.ok(Math.abs(f.lower_adjust - (f.TE_adjust - z * f.seTE_adjust)) < 1e-12);
    f.upper_slope.forEach((u, i) => assert.ok(Math.abs(u - (f.TE_slope[i] + z * f.seTE_slope[i])) < 1e-12));
    assert.notEqual(f.lower_adjust, base.lower_adjust);
  }
  // sign.rsb: the first point whose p is above it. s23's p along the line starts 0.6625, 0.9926, ...
  assert.equal(base.sel_adj, 1);
  const strict = pageFit(D.TE, D.seTE, { sign_rsb: 0.7 });
  assert.equal(strict.sel_adj, 2); assert.equal(strict.TE_adjust, base.TE_slope[1]);
  const all = pageFit(D.TE, D.seTE, { sign_rsb: 0.9999 });
  assert.equal(all.sel_adj, null); assert.ok(Number.isNaN(all.TE_adjust), 'withheld when every point is significant');
});

test('P11: rho.bound is honoured at every point, in both fits', () => {
  const f = pageFit(D.TE, D.seTE, { rho_bound: 0.5 });
  assert.equal(f.rho_bound, 0.5);
  assert.ok(f.rho_slope.every(r => Math.abs(r) <= 0.5));
  assert.ok(f.par_with_beta.every(p => Math.abs(p[1]) <= 0.5));
  assert.ok(f.contour_par.every(p => Math.abs(p.par[1]) <= 0.5));
});

test('P15: implied number of unpublished studies', () => {
  base.gamma0_slope.forEach((g0, i) => {
    const n = D.seTE.reduce((a, s) => { const p = CC.pnorm(g0 + base.gamma1_slope[i] / s); return a + (1 - p) / p; }, 0);
    assert.ok(Math.abs(n - base.N_unpubl_unord[i]) < 1e-12);
  });
  assert.equal(base.N_unpubl[0], 0, 'no selection at the first point');
});
