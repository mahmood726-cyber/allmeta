// [B4] multiplicative-nma: scale-relative pivot. inverse() in shared/multiplicative-nma.js refused any pivot
// below an ABSOLUTE 1e-14. X'WX is in weight units, 1 / (effect units)^2, so the same network with effects and
// SEs multiplied by 1e8 (every entry ~1e-16) was refused as a "singular network design" - on the
// multiplicative-NMA page (AlmMultiplicativeNMA.fit) and on the transported-NMA page, whose source and
// transported random-effects NMA use the same _fitWLS. The same absolute cutoff accepted a rounding-error pivot
// of a genuinely singular matrix: a disconnected network was fitted at ordinary scale and returned numbers.
// Runs the shared engines in node:vm, as the pages load them (ma-core.js, multiplicative-nma.js,
// transported-nma-v1.js).
//  (1) multiplicative fit at x1e-8 .. x1e8 matches netmeta at x1 under the exact unit transformation
//      (tests/fixtures/b4-multiplicative-nma-pivot-reference.R -> .json; netmeta common effect, sqrt(phi)
//      inflation, base-R Paule-Mandel tau2), 1e-9 relative; the AIC verdict is unit-free;
//  (2) transported NMA at x1e8 matches the R reference at x1 (b4-transported-nma-pm-reference.json, metafor);
//  (3) a genuinely singular design is refused at every scale: disconnected networks (including one the old
//      pivot accepted at x1), a treatment with no contrast, and a connected design whose X'WX is singular in
//      double precision (condition number ~1e22);
//  (4) a valid but badly scaled design (one study 1e5 times more precise) is fitted, not refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = new URL('../../../../', import.meta.url);
const ref = JSON.parse(readFileSync(new URL('tests/fixtures/b4-multiplicative-nma-pivot-reference.json', root), 'utf8'));
const tref = JSON.parse(readFileSync(new URL('tests/fixtures/b4-transported-nma-pm-reference.json', root), 'utf8'));
const SCALES = [1e-8, 1e-4, 1, 1e4, 1e8];
const SING_SCALES = [1e-150, 1e-8, 1e-4, 1, 1e4, 1e8, 1e150];
const TOL = 1e-9;

function engines() {
  const ctx = { console };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of ['shared/ma-core.js', 'shared/multiplicative-nma.js', 'shared/transported-nma-v1.js'])
    vm.runInContext(readFileSync(new URL(f, root), 'utf8'), ctx, { filename: f });
  return ctx;
}
const N = engines();
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
function compare(bad, what, page, expected, tol = TOL) {
  if (!(Number.isFinite(page) && (expected === 0 ? Math.abs(page) <= tol : rel(page, expected) <= tol)))
    bad.push(`${what}: page ${page}, expected ${expected}`);
}
// jsonlite writes each data frame as an array of rows {A, B, te, se}; effect = B vs A
const rowsOf = (net, s) => net.map(r => ({ trtA: r.A, trtB: r.B, yi: r.te * s, sei: r.se * s }));
const refCase = (name, s) => ref.cases.find(c => c.network_name === name && c.scale === s);

// ---------------------------------------------------------------- (1) multiplicative fit vs netmeta
for (const name of ['four', 'three']) {
  const R = refCase(name, 1);
  const x1 = N.AlmMultiplicativeNMA.fit(rowsOf(ref.networks[name], 1), R.treatments);
  for (const s of SCALES) {
    test(`(1) ${name}-treatment network x${s}: multiplicative fit matches netmeta at x1 under the unit transformation`, () => {
      const f = N.AlmMultiplicativeNMA.fit(rowsOf(ref.networks[name], s), R.treatments), bad = [];
      assert.equal(f.ok, true, `x${s} refused: ${f.error}`);
      assert.equal(f.df, R.df, 'df');
      compare(bad, 'Q', f.Q, R.Q);
      compare(bad, 'phi', f.phi, R.phi);
      compare(bad, 'additive PM tau2 / s^2', f.additive.tau2 / (s * s), R.tau2_pm);
      R.treatments.forEach((t, i) => {
        if (i === 0) return;
        compare(bad, `${t} estimate / s`, f.effects[t].estimate / s, R.estimate[i]);
        compare(bad, `${t} SE (fixed) / s`, f.effects[t].seFE / s, R.se_fe[i]);
        compare(bad, `${t} SE (multiplicative) / s`, f.effects[t].se / s, R.se_mult[i]);
      });
      // the AIC difference is unit-free (the log(s^2) terms cancel); the verdict must not move with the units
      assert.ok(Math.abs(f.aicDiff - x1.aicDiff) <= 1e-8 * Math.max(1, Math.abs(x1.aicDiff)), `dAIC ${f.aicDiff} vs x1 ${x1.aicDiff}`);
      assert.equal(f.prefer, x1.prefer, 'AIC verdict');
      assert.equal(bad.length, 0, `x${s}: ${bad.length} quantities differ from netmeta:\n  ` + bad.join('\n  '));
    });
  }
}

// ---------------------------------------------------------------- (2) transported NMA at x1e8
test('(2) transported NMA at x1e8 matches the R reference at x1 (metafor) under the unit transformation', () => {
  const s = 1e8, bad = [];
  const rows = tref.rows.map((r, i) => ({ trtA: r.trtA, trtB: r.trtB, yi: r.yi * s, sei: r.sei * s, study: i, _label: r.study }));
  const studies = tref.rows.map(r => ({ label: r.study, cov: { age: r.age } }));
  const r = N.AlmTransportedNMA.run({ studies, rows, treatments: tref.treatments, target: tref.target, higherIsBetter: true });
  assert.equal(r.ok, true, `x1e8 refused: ${r.error}`);
  compare(bad, 'ESS', r.transport.ess, tref.ess);
  for (const part of ['source', 'transported']) {
    const a = r[part], R = tref[part];
    compare(bad, `${part} tau2 / s^2`, a.tau2 / (s * s), R.tau2);
    tref.treatments.forEach((t, i) => {
      compare(bad, `${part} P-score ${t}`, a.pScore[t], R.pScore[i]);
      if (i === 0) return;
      compare(bad, `${part} ${t} estimate / s`, a.effects[t].estimate / s, R.estimate[i]);
      compare(bad, `${part} ${t} SE / s`, a.effects[t].se / s, R.se[i]);
      compare(bad, `${part} ${t} CI lower / s`, a.effects[t].ciLo / s, R.ciLo[i]);
      compare(bad, `${part} ${t} CI upper / s`, a.effects[t].ciHi / s, R.ciHi[i]);
    });
  }
  assert.equal(bad.length, 0, `${bad.length} quantities differ from R:\n  ` + bad.join('\n  '));
});

// ---------------------------------------------------------------- (3) singular designs refused at every scale
// netmeta refuses the disconnected network at every factor ("Network consists of 2 separate sub-networks").
const SINGULAR = {
  'disconnected {A,B} | {C,D} (netmeta reference network)': {
    rows: rowsOf(ref.networks.disconnected, 1), trts: ['A', 'B', 'C', 'D'] },
  // the reference component {A,B} and a five-edge component {C,D,E,F}; the absolute 1e-14 pivot ACCEPTED this
  // design at x1 (a rounding-error pivot ~1e-14) and returned effects for C..F that the data cannot identify
  'disconnected {A,B} | {C,D,E,F}, accepted at x1 by the absolute pivot': {
    rows: [
      { trtA: 'A', trtB: 'B', yi: 0.852044086368775, sei: 0.14148788000060614 },
      { trtA: 'C', trtB: 'D', yi: 0.45599723395705094, sei: 0.3336533348465586 },
      { trtA: 'D', trtB: 'E', yi: 0.20532922037193982, sei: 0.34046203735771685 },
      { trtA: 'C', trtB: 'E', yi: 0.6515395704896839, sei: 0.17766836603529207 },
      { trtA: 'E', trtB: 'F', yi: 0.4074265171808314, sei: 0.2352422774700645 },
      { trtA: 'C', trtB: 'F', yi: 0.889858131245644, sei: 0.3036835536610724 }],
    trts: ['A', 'B', 'C', 'D', 'E', 'F'] },
  'treatment D listed but in no contrast': {
    rows: rowsOf(ref.networks.three, 1), trts: ['A', 'B', 'C', 'D'] },
  // connected, but X'WX = [[1e24 + 100, -1e24], [-1e24, 1e24]] (x 1/s^2): 1e24 + 100 rounds to 1e24, so the
  // matrix is singular in double precision and the second pivot is exactly 0 at every scale
  'connected, singular in double precision (SE ratio 1e11)': {
    rows: [{ trtA: 'A', trtB: 'B', yi: 0.3, sei: 0.1 }, { trtA: 'B', trtB: 'C', yi: 0.2, sei: 1e-12 },
           { trtA: 'A', trtB: 'B', yi: 0.25, sei: 0.1 }],
    trts: ['A', 'B', 'C'],
    scales: SCALES },   // at x1e-150 the 1e-12 SE squared underflows to 0: a different defect, not this one
};
for (const [name, c] of Object.entries(SINGULAR)) {
  test(`(3) refused at every scale: ${name}`, () => {
    const bad = [];
    for (const s of c.scales || SING_SCALES) {
      const f = N.AlmMultiplicativeNMA.fit(c.rows.map(r => ({ ...r, yi: r.yi * s, sei: r.sei * s })), c.trts);
      if (f.ok || !/singular/.test(f.error)) bad.push(`x${s}: ${f.ok ? 'FITTED, effects ' + JSON.stringify(f.effects) : f.error}`);
    }
    assert.equal(bad.length, 0, `not refused as singular:\n  ` + bad.join('\n  '));
  });
}
test('(3) transported NMA refuses the disconnected network at every scale', () => {
  const c = SINGULAR['disconnected {A,B} | {C,D,E,F}, accepted at x1 by the absolute pivot'], bad = [];
  // two more contrasts so the residual df is positive in each component, and an age covariate per study
  const base = c.rows.concat([{ trtA: 'A', trtB: 'B', yi: 0.5, sei: 0.2 }, { trtA: 'C', trtB: 'D', yi: 0.3, sei: 0.2 }]);
  const studies = base.map((r, i) => ({ label: 'S' + i, cov: { age: 50 + 3 * i } }));
  for (const s of SING_SCALES) {
    const rows = base.map((r, i) => ({ ...r, yi: r.yi * s, sei: r.sei * s, study: i, _label: 'S' + i }));
    const r = N.AlmTransportedNMA.run({ studies, rows, treatments: c.trts, target: { age: 60 }, higherIsBetter: true });
    if (r.ok || !/singular/.test(r.error)) bad.push(`x${s}: ${r.ok ? 'FITTED' : r.error}`);
  }
  assert.equal(bad.length, 0, `not refused as singular:\n  ` + bad.join('\n  '));
});

// ---------------------------------------------------------------- (5) review of PR #827: exact ill-conditioned input
// Codex review: B-C has SE 2^-26, so weight 2^52; X'WX has the block [[2^52 + 1, -2^52], [-2^52, 2^52]], every entry
// exact, and elimination gives a pivot of exactly 1. Main (absolute 1e-14) fits it exactly; a column-relative
// tolerance (3 * EPS * 2^52 = 3) refused it as "singular". Analytical answer: B = C = 0, D = 1.25, Q = 0.125.
// Scaled by powers of two only, so every weight stays exact and the exact answer is the same at every factor.
test('(5) connected design with a pivot of exactly 1 next to a weight of 2^52: fitted exactly at 2^k, x1e-8 and x1e8', () => {
  const base = [{ trtA: 'A', trtB: 'B', yi: 0, sei: 1 }, { trtA: 'B', trtB: 'C', yi: 0, sei: 2 ** -26 },
    { trtA: 'A', trtB: 'D', yi: 1, sei: 1 }, { trtA: 'A', trtB: 'D', yi: 1.5, sei: 1 }];
  const bad = [];
  for (const s of [1e-8, 2 ** -26, 2 ** -13, 1, 2 ** 13, 2 ** 26, 1e8]) {
    const k = Math.log2(s).toFixed(1);
    const f = N.AlmMultiplicativeNMA.fit(base.map(r => ({ ...r, yi: r.yi * s, sei: r.sei * s })), ['A', 'B', 'C', 'D']);
    if (!f.ok) { bad.push(`x2^${k} refused: ${f.error}`); continue; }
    const got = [f.effects.B.estimate / s, f.effects.C.estimate / s, f.effects.D.estimate / s, f.Q];
    const want = [0, 0, 1.25, 0.125];
    got.forEach((g, i) => { if (Math.abs(g - want[i]) > 1e-12) bad.push(`x2^${k} ${['B', 'C', 'D', 'Q'][i]} = ${g}, exact ${want[i]}`); });
  }
  assert.equal(bad.length, 0, bad.join('\n'));
});

// agy review of PR #827: the same defect with p = 2 and p = 20 (n * EPS * column max > 1 while the exact pivot is 1).
// Answers are exact (df = 0, the fit interpolates). netmeta 3.6.1 refuses both ("system is computationally singular",
// its own rcond check), so the reference is exact rational arithmetic: the inputs are identified exactly.
const AGY = {
  'p = 2 (A-B SE 1, B-C SE 2e-8)': {
    rows: [{ trtA: 'A', trtB: 'B', yi: 0.5, sei: 1 }, { trtA: 'B', trtB: 'C', yi: 0, sei: 2e-8 }],
    trts: ['A', 'B', 'C'], want: { B: 0.5, C: 0.5 } },
  'p = 20 (T1-T2 SE 6e-8)': {
    rows: [{ trtA: 'T0', trtB: 'T1', yi: 0.5, sei: 1 }, { trtA: 'T1', trtB: 'T2', yi: 0, sei: 6e-8 }]
      .concat(Array.from({ length: 18 }, (_, i) => ({ trtA: 'T0', trtB: 'T' + (i + 3), yi: (i + 3) / 10, sei: 1 }))),
    trts: Array.from({ length: 21 }, (_, i) => 'T' + i),
    want: Object.fromEntries([['T1', 0.5], ['T2', 0.5]].concat(Array.from({ length: 18 }, (_, i) => ['T' + (i + 3), (i + 3) / 10]))) },
};
for (const [name, c] of Object.entries(AGY)) {
  // Refusal must not depend on the units: fitted at x1e-8, x1 and x1e8. The exact answer is asserted where scaling is
  // exact (powers of two). At x1e-8 / x1e8 the rounded SE^2 leaves the identifying information in the last bits of
  // X'WX and the normal-equations solve is off by up to ~10% here (condition number ~1e15): a limitation of the
  // solver that origin/main shares (it refuses these at x1e8 and fits other such designs inaccurately at x1),
  // recorded, not hidden, and outside what a pivot rule can decide.
  test(`(5) ill-conditioned but identified, ${name}: fitted at x1e-8, x1, x1e8; exact at 2^k`, () => {
    const bad = [];
    for (const s of [1e-8, 2 ** -26, 1, 2 ** 26, 1e8]) {
      const f = N.AlmMultiplicativeNMA.fit(c.rows.map(r => ({ ...r, yi: r.yi * s, sei: r.sei * s })), c.trts);
      if (!f.ok) { bad.push(`x${s} refused: ${f.error}`); continue; }
      if (s === 1e-8 || s === 1e8) continue;
      for (const [t, v] of Object.entries(c.want)) compare(bad, `x${s} ${t} estimate / s`, f.effects[t].estimate / s, v, 1e-9);
    }
    assert.equal(bad.length, 0, bad.join('\n'));
  });
}

// Codex review round 2 of PR #827: four parallel A-B rows (weight 1 each) summed BEFORE a B-C weight of 2^54 give a computed
// B diagonal of exactly 2^54 + 4, so the link to the reference survives collectively; a per-row leave-one-out survival
// test rejected each A-B row and refused the network. Main fits it exactly: B = C = 0, D = 1.25, Q = 0.125.
// Collective survival across DIFFERENT edges too: B linked to A (weight 1) and to E (weight 1, E-A weight 1) beside two B-C
// rows of 2^52: the computed B diagonal 2^53 + 2 is exact, though leaving out either weight-1 row rounds it to 2^53 (a regression check;
// the per-row test happened to pass it through E). And the same A-B rows placed AFTER the 2^54 row are each rounded away
// (B diagonal exactly 2^54): that computed block is exactly singular and must be refused (main's pivot is 0 there too).
test('(5) links that survive only collectively are links; links rounded away are not (Codex round 2)', () => {
  const AB = { trtA: 'A', trtB: 'B', yi: 0, sei: 1 }, BC = { trtA: 'B', trtB: 'C', yi: 0, sei: 2 ** -27 };
  const AD = [{ trtA: 'A', trtB: 'D', yi: 1, sei: 1 }, { trtA: 'A', trtB: 'D', yi: 1.5, sei: 1 }];
  const bad = [];
  for (const s of [2 ** -26, 1, 2 ** 26]) {
    const sc = rows => rows.map(r => ({ ...r, yi: r.yi * s, sei: r.sei * s }));
    const f = N.AlmMultiplicativeNMA.fit(sc([AB, AB, AB, AB, BC, ...AD]), ['A', 'B', 'C', 'D']);
    if (!f.ok) bad.push(`x${s} four A-B rows first: refused: ${f.error}`);
    else [['B', 0], ['C', 0], ['D', 1.25]].forEach(([t, v]) => { if (Math.abs(f.effects[t].estimate / s - v) > 1e-12) bad.push(`x${s} ${t} = ${f.effects[t].estimate / s}`); });
    const g = N.AlmMultiplicativeNMA.fit(sc([{ trtA: 'A', trtB: 'B', yi: 0, sei: 1 }, { trtA: 'B', trtB: 'E', yi: 0, sei: 1 },
      { trtA: 'A', trtB: 'E', yi: 0, sei: 1 }, { trtA: 'B', trtB: 'C', yi: 0, sei: 2 ** -26 },
      { trtA: 'B', trtB: 'C', yi: 0, sei: 2 ** -26 }, ...AD]), ['A', 'B', 'C', 'D', 'E']);
    if (!g.ok) bad.push(`x${s} collective across edges: refused: ${g.error}`);
    const h = N.AlmMultiplicativeNMA.fit(sc([BC, AB, AB, AB, AB, ...AD]), ['A', 'B', 'C', 'D']);
    if (h.ok) bad.push(`x${s} A-B rows after the 2^54 row (each rounded away): FITTED`);
  }
  assert.equal(bad.length, 0, bad.join('\n'));
});

// Codex review round 3 of PR #827: the diagonal's rounding error need not come from the reference link. A-B (weight 1),
// B-C (weight 2^52) and four B-C rows of weight 0.25: the 0.25s round away from the B and C diagonals AND from the B-C
// off-diagonal, so the computed block is [[2^52 + 1, -2^52], [-2^52, 2^52]] with determinant 2^52 and its reference
// link (1) intact. Comparing the diagonal's total rounding error (-1) with the reference weight (1) refused it. Main fits
// it exactly: B = C = 0, D = 1.25, Q = 0.125.
test('(5) rounding lost from non-reference links does not cut the reference link (Codex round 3)', () => {
  const rows = [{ trtA: 'A', trtB: 'B', yi: 0, sei: 1 }, { trtA: 'B', trtB: 'C', yi: 0, sei: 2 ** -26 }]
    .concat(Array.from({ length: 4 }, () => ({ trtA: 'B', trtB: 'C', yi: 0, sei: 2 })))
    .concat([{ trtA: 'A', trtB: 'D', yi: 1, sei: 1 }, { trtA: 'A', trtB: 'D', yi: 1.5, sei: 1 }]);
  const bad = [];
  for (const s of [1e-8, 2 ** -26, 1, 2 ** 26, 1e8]) {
    const f = N.AlmMultiplicativeNMA.fit(rows.map(r => ({ ...r, yi: r.yi * s, sei: r.sei * s })), ['A', 'B', 'C', 'D']);
    if (!f.ok) { bad.push(`x${s} refused: ${f.error}`); continue; }
    if (s === 1e-8 || s === 1e8) continue;   // exact answer asserted where scaling is exact
    [['B', 0], ['C', 0], ['D', 1.25]].forEach(([t, v]) => { if (Math.abs(f.effects[t].estimate / s - v) > 1e-12) bad.push(`x${s} ${t} = ${f.effects[t].estimate / s}`); });
  }
  assert.equal(bad.length, 0, bad.join('\n'));
});

// Codex review round 4 of PR #827: rounding can MOVE the ground between basic parameters of one component. Rows
// B-C 2^-26, A-C 1, B-C 1, B-C 2^-26, A-B 1, A-D 1, A-D 1.5 give the computed block [[L, -L], [-L, L + 2]] (L = 2^53,
// determinant 2L): row sums [0, 2] against reference weights [1, 1]. Per parameter both looked cut; the component's
// total ground (2) is carried exactly. Main fits it exactly: B = C = 0, D = 1.25, Q = 0.125.
test('(5) the reference link is a property of a component, not of one parameter (Codex round 4)', () => {
  const rows = [{ trtA: 'B', trtB: 'C', yi: 0, sei: 2 ** -26 }, { trtA: 'A', trtB: 'C', yi: 0, sei: 1 },
    { trtA: 'B', trtB: 'C', yi: 0, sei: 1 }, { trtA: 'B', trtB: 'C', yi: 0, sei: 2 ** -26 }, { trtA: 'A', trtB: 'B', yi: 0, sei: 1 },
    { trtA: 'A', trtB: 'D', yi: 1, sei: 1 }, { trtA: 'A', trtB: 'D', yi: 1.5, sei: 1 }];
  const bad = [];
  for (const s of [1e-8, 2 ** -26, 1, 2 ** 26, 1e8]) {
    const f = N.AlmMultiplicativeNMA.fit(rows.map(r => ({ ...r, yi: r.yi * s, sei: r.sei * s })), ['A', 'B', 'C', 'D']);
    if (!f.ok) { bad.push(`x${s} refused: ${f.error}`); continue; }
    if (s === 1e-8 || s === 1e8) continue;   // exact answer asserted where scaling is exact
    [['B', 0], ['C', 0], ['D', 1.25]].forEach(([t, v]) => { if (Math.abs(f.effects[t].estimate / s - v) > 1e-12) bad.push(`x${s} ${t} = ${f.effects[t].estimate / s}`); });
  }
  assert.equal(bad.length, 0, bad.join('\n'));
});

// Codex review round 5 of PR #827: weights near the top of the double range (SE 1e-154: weight 1e308). Main fits
// [[1e308, -1], [-1, 1e308]] at x1 (B = C = 0, Q = 0); so does the page, and at x2^-k while the weights stay finite.
// An input that cannot be rescaled to smallest weight in [0.5, 2) without a weight overflowing (SEs 1e-146 beside 1e8)
// has no main behaviour to reproduce: it is refused BY NAME (SE range), never as "singular" and never fitted.
test('(5) weights near the top of the double range (Codex round 5)', () => {
  const bad = [];
  const tri = (a, b, c) => [{ trtA: 'A', trtB: 'B', yi: 0, sei: a }, { trtA: 'A', trtB: 'C', yi: 0, sei: b }, { trtA: 'B', trtB: 'C', yi: 0, sei: c }];
  for (const k of [0, 1, 2, 8]) {
    const s = 2 ** k, f = N.AlmMultiplicativeNMA.fit(tri(1e-154 * s, 1e-154 * s, s), ['A', 'B', 'C']);
    if (!f.ok) bad.push(`x2^${k} refused: ${f.error}`);
    else if (f.effects.B.estimate !== 0 || f.effects.C.estimate !== 0 || f.Q !== 0) bad.push(`x2^${k}: B ${f.effects.B.estimate}, C ${f.effects.C.estimate}`);
  }
  const g = N.AlmMultiplicativeNMA.fit(tri(1e-146, 1e-146, 1e8), ['A', 'B', 'C']);
  if (g.ok || !/double-precision range/.test(g.error)) bad.push(`SEs 1e-146, 1e-146, 1e8: ${g.ok ? 'FITTED' : g.error}`);
  assert.equal(bad.length, 0, bad.join('\n'));
});

// agy review of PR #827 (B2): a bridge whose weight is 0 (SE 1e160: SE^2 overflows) or is rounded away next to the other
// weights (SE 1e152 at x1e-8: weight 1e-304) leaves an EXACTLY singular X'WX; the structural connectivity check counted the
// row anyway and rounding noise passed the pivot test (inv[0][0] ~ 5.6e14). Must be refused at x1e-8, x1, x1e8.
test('(3) a bridge with zero or rounded-away weight is refused at every scale (agy B2)', () => {
  const rows = [{ trtA: 'A', trtB: 'B', yi: 0.1, sei: 1e160 }, { trtA: 'B', trtB: 'C', yi: 0.2, sei: 0.7 },
    { trtA: 'C', trtB: 'D', yi: 0.3, sei: 0.9 }, { trtA: 'D', trtB: 'E', yi: 0.4, sei: 1.1 },
    { trtA: 'B', trtB: 'E', yi: 0.5, sei: 1.3 }, { trtA: 'B', trtB: 'D', yi: 0.6, sei: 0.7 }];
  const bad = [];
  for (const s of [1e-8, 1, 1e8]) {
    const f = N.AlmMultiplicativeNMA.fit(rows.map(r => ({ ...r, yi: r.yi * s, sei: r.sei * s })), ['A', 'B', 'C', 'D', 'E']);
    if (f.ok) bad.push(`x${s}: FITTED, B = ${f.effects.B.estimate}, SE ${f.effects.B.seFE}`);
  }
  assert.equal(bad.length, 0, 'not refused:\n  ' + bad.join('\n  '));
});

// ---------------------------------------------------------------- (4) badly scaled but valid
test('(4) one study 1e5 times more precise than the rest: fitted at every scale, estimates scale with the units', () => {
  const net = ref.networks.four, trts = refCase('four', 1).treatments;
  const rows0 = rowsOf(net, 1); rows0[0].sei = 1.2e-6;
  const f1 = N.AlmMultiplicativeNMA.fit(rows0, trts), bad = [];
  assert.equal(f1.ok, true, `x1 refused: ${f1.error}`);
  for (const s of SCALES) {
    const f = N.AlmMultiplicativeNMA.fit(rows0.map(r => ({ ...r, yi: r.yi * s, sei: r.sei * s })), trts);
    if (!f.ok) { bad.push(`x${s} refused: ${f.error}`); continue; }
    for (const t of trts.slice(1)) compare(bad, `x${s} ${t} estimate / s`, f.effects[t].estimate / s, f1.effects[t].estimate, 1e-8);
  }
  assert.equal(bad.length, 0, bad.join('\n'));
});

// ---------------------------------------------------------------- (6) unit invariance: the PR #827 scope
// The bug is that the page was not unit-invariant (fitted at x1, refused at x1e8). The fix target is: behave at every scale
// exactly as origin/main behaves on the input rescaled (by a power of two) so that its smallest sampling weight is in
// [0.5, 2). Ill-conditioning beyond main's own behaviour there is out of scope (main fits some such inputs inaccurately).
//  (i)  inputs whose smallest sampling weight is in [0.5, 2): fit/refuse and EVERY output identical to main (e3263d40);
//  (ii) the same inputs with effects and SEs x 2^k: the same decision, and every output exactly the x1 output scaled;
//  (iii) agy round 5 #1 (heavy pairs C-D and E-F hung off B; main refuses it at x1): refused at every scale.
const MAIN_SHA = 'e3263d40';
let MAIN = null, mainSkip = false;
try {
  const src = execFileSync('git', ['show', `${MAIN_SHA}:shared/multiplicative-nma.js`], { cwd: fileURLToPath(root), encoding: 'utf8' });
  const ctx = { console }; ctx.window = ctx; ctx.globalThis = ctx; vm.createContext(ctx);
  vm.runInContext(readFileSync(new URL('shared/ma-core.js', root), 'utf8'), ctx);
  vm.runInContext(src, ctx);
  MAIN = ctx.AlmMultiplicativeNMA;
} catch (e) { mainSkip = `origin/main ${MAIN_SHA} not readable with git show (needs full history): ${e.message}`; }

function corpus(nWanted) {
  let seed = 4242; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const T = ['A', 'B', 'C', 'D', 'E'], out = [];
  while (out.length < nWanted) {
    const spread = [0, 4, 10, 20, 34][Math.floor(rnd() * 5)];
    const se = () => Math.pow(2, -Math.floor(rnd() * (spread + 1))) * (0.71 + rnd() * 0.7);
    const perm = T.slice().sort(() => rnd() - 0.5), rows = [], chain = rnd() < 0.9;
    for (let i = 1; i < perm.length; i++) if (chain || rnd() < 0.7) rows.push({ trtA: perm[i - 1], trtB: perm[i], yi: Math.round(rnd() * 100) / 100, sei: se() });
    for (let e = 0; e < Math.floor(rnd() * 5); e++) { const a = T[Math.floor(rnd() * 5)], b = T[Math.floor(rnd() * 5)]; if (a !== b) rows.push({ trtA: a, trtB: b, yi: Math.round(rnd() * 100) / 100, sei: se() }); }
    const wmin = Math.min(...rows.map(r => 1 / (r.sei * r.sei)));
    if (rows.length && wmin >= 0.5 && wmin < 2) out.push({ rows, trts: T });
  }
  return out;
}
const CORPUS = corpus(1500);   // ill-conditioned (SE spread up to 2^34) and some disconnected networks

test('(6i) smallest sampling weight in [0.5, 2): every decision and every output identical to origin/main', { skip: mainSkip }, () => {
  const bad = [];
  const nets = CORPUS.concat(['four', 'three'].map(name => ({ rows: rowsOf(ref.networks[name], 1), trts: refCase(name, 1).treatments })));
  let fitted = 0, refit = 0;
  for (const c of nets) {
    const h = N.AlmMultiplicativeNMA.fit(c.rows, c.trts), m = MAIN.fit(c.rows, c.trts);
    if (h.ok && m.ok) fitted++;
    // disconnected networks are refused structurally; main's rounding-error pivot fitted some of them (meaningless output)
    if (!h.ok && /singular/.test(h.error) && m.ok && !connectedRows(c.rows, c.trts)) continue;
    // Main also refuses a random-effects fit whose weights fall below its pivot only because tau2 >> v. The page refits
    // that one when the design is well conditioned; its tau2 must then solve main's own equation, Q(tau2) = df.
    if (h.ok && !m.ok && /singular/.test(m.error) && h.additive.tau2 > 0) {
      const d = N.AlmMultiplicativeNMA._buildDesign(c.rows, c.trts), df = d.y.length - d.p;
      const Q = N.AlmMultiplicativeNMA._fitWLS(d.X, d.y, d.v, h.additive.tau2).Q;
      if (Math.abs(Q - df) <= 1e-6 * df) { refit++; continue; }
    }
    if (JSON.stringify(h) !== JSON.stringify(m)) bad.push(JSON.stringify(c.rows).slice(0, 160));
  }
  assert.ok(refit <= 5, `${refit} refits main refuses`);
  assert.ok(fitted > 500, `only ${fitted} of ${nets.length} fitted`);
  assert.equal(bad.length, 0, `${bad.length} of ${nets.length} differ from main:\n  ` + bad.slice(0, 5).join('\n  '));
});

function connectedRows(rows, trts) {
  const parent = Object.fromEntries(trts.map(t => [t, t]));
  const find = a => (parent[a] === a ? a : (parent[a] = find(parent[a])));
  for (const r of rows) parent[find(r.trtA)] = find(r.trtB);
  return trts.every(t => find(t) === find(trts[0]));
}

test('(6ii) effects and SEs x 2^k: the same decision and exactly the x1 outputs scaled', () => {
  const bad = [];
  const same = (a, b, what) => { if (!Object.is(a, b)) bad.push(`${what}: ${a} vs ${b}`); };
  for (const c of CORPUS.slice(0, 600)) {
    const f1 = N.AlmMultiplicativeNMA.fit(c.rows, c.trts);
    for (const k of [-20, -3, 3, 20]) {
      const s = 2 ** k, fk = N.AlmMultiplicativeNMA.fit(c.rows.map(r => ({ ...r, yi: r.yi * s, sei: r.sei * s })), c.trts);
      if (f1.ok !== fk.ok) { bad.push(`x2^${k}: ok ${fk.ok} vs x1 ${f1.ok}`); continue; }
      if (!f1.ok) { same(fk.error, f1.error, 'error'); continue; }
      for (const t of c.trts) for (const q of ['estimate', 'se', 'seFE', 'ciLo', 'ciHi']) same(fk.effects[t][q] / s, f1.effects[t][q], `x2^${k} ${t} ${q}`);
      for (const q of ['Q', 'df', 'phi', 'I2', 'prefer']) same(fk[q], f1[q], `x2^${k} ${q}`);
      same(fk.additive.tau2 / (s * s), f1.additive.tau2, `x2^${k} tau2`);
      if (f1.aicDiff !== null && !(Math.abs(fk.aicDiff - f1.aicDiff) <= 1e-9 * Math.max(1, Math.abs(f1.aicDiff)))) bad.push(`x2^${k} aicDiff ${fk.aicDiff} vs ${f1.aicDiff}`);
    }
  }
  assert.equal(bad.length, 0, `${bad.length} differences:\n  ` + bad.slice(0, 8).join('\n  '));
});

test('(6iii) agy round 5 #1 (heavy pairs C-D, E-F hung off B): refused at every scale, as main refuses it at x1', { skip: mainSkip }, () => {
  const rows = [{ trtA: 'A', trtB: 'B', yi: 0.1, sei: 0.3 }, { trtA: 'C', trtB: 'D', yi: 0.2, sei: 1e-10 },
    { trtA: 'B', trtB: 'C', yi: 0.3, sei: 0.9 }, { trtA: 'B', trtB: 'D', yi: 0.4, sei: 1.1 },
    { trtA: 'E', trtB: 'F', yi: 0.5, sei: 1.1e-10 }, { trtA: 'B', trtB: 'E', yi: 0.6, sei: 0.9 }, { trtA: 'B', trtB: 'F', yi: 0.7, sei: 1.1 }];
  const T = ['A', 'B', 'C', 'D', 'E', 'F'];
  assert.equal(MAIN.fit(rows, T).ok, false, 'main refuses it at x1');
  const bad = [];
  for (const s of [1e-8, 2 ** -26, 1, 2 ** 26, 1e8]) {
    const f = N.AlmMultiplicativeNMA.fit(rows.map(r => ({ ...r, yi: r.yi * s, sei: r.sei * s })), T);
    if (f.ok) bad.push(`x${s}: FITTED (Q ${f.Q})`);
  }
  assert.equal(bad.length, 0, bad.join('\n'));
});

// Codex final review of PR #827: the weight scale s = 4^k overflowed to Infinity when the smallest weight is >= 2^1023
// (one contrast, SE 1e-154: weight 1e308), so the cutoff was Infinity and a scalar design main fits was refused. The
// cutoff must be formed without overflow (and without underflow at the other end of the range).
test('(6iv) extreme weight scales: the cutoff does not overflow (Codex final review)', { skip: mainSkip }, () => {
  const bad = [];
  for (const [yi, sei] of [[1e-154, 1e-154], [1e153, 1e153], [2 ** -511, 2 ** -511], [2 ** 511, 2 ** 511]]) {
    const rows = [{ trtA: 'A', trtB: 'B', yi, sei }];
    const h = N.AlmMultiplicativeNMA.fit(rows, ['A', 'B']), m = MAIN.fit(rows, ['A', 'B']);
    if (!h.ok) bad.push(`SE ${sei}: refused: ${h.error}`);
    else if (!(Math.abs(h.effects.B.estimate - yi) <= 4 * Number.EPSILON * yi && Math.abs(h.effects.B.seFE - sei) <= 4 * Number.EPSILON * sei)) bad.push(`SE ${sei}: estimate ${h.effects.B.estimate}, seFE ${h.effects.B.seFE}`);
    if (sei === 1e-154 && !m.ok) bad.push('main refuses the SE 1e-154 case (test premise)');
  }
  assert.equal(bad.length, 0, bad.join('\n'));
});

// agy final review of PR #827: at effects and SEs x 2^511 (variance 4.5e307, a normal double) the fit is exact but the
// log-likelihood's log(2 pi v) overflowed (2 pi v > MAX_VALUE), so the AIC comparison came out "degenerate" while it
// is "multiplicative" (dAIC 6.78) at every other scale. The AIC verdict must be unit-invariant too.
test('(6v) AIC verdict at the top of the double range (agy final review)', () => {
  const rows = s => [{ trtA: 'A', trtB: 'B', yi: 0.1 * s, sei: s }, { trtA: 'A', trtB: 'C', yi: 0.8 * s, sei: s },
    { trtA: 'B', trtB: 'C', yi: 0.1 * s, sei: s }];
  const f1 = N.AlmMultiplicativeNMA.fit(rows(1), ['A', 'B', 'C']), bad = [];
  assert.equal(f1.prefer, 'multiplicative');
  for (const k of [-511, -300, 300, 510, 511]) {
    const f = N.AlmMultiplicativeNMA.fit(rows(2 ** k), ['A', 'B', 'C']);
    if (!f.ok || f.prefer !== f1.prefer || !(Math.abs(f.aicDiff - f1.aicDiff) <= 1e-9)) bad.push(`x2^${k}: ok ${f.ok}, prefer ${f.prefer}, aicDiff ${f.aicDiff}`);
  }
  assert.equal(bad.length, 0, bad.join('\n'));
});

// Codex final review round 2 of PR #827: every weight finite (7.99e307 each: three A-B contrasts, SE 0.75 x 2^-511) but
// their SUM in X'WX overflowed, and the page returned estimate 0, SE 0 with ok: true. Main fits the rescaled input
// (smallest weight 1.78) exactly: estimate 0.5, SE 0.433, Q 0.222. Arithmetic must happen on the rescaled input.
// Sweep: three networks at every 2^k with representable weights must give the x1 decision and the x1 outputs scaled
// (relative 1e-12: values that land in the subnormal range lose their last bits).
test('(6vi) whole double range: the x1 decision and outputs at every 2^k (Codex final review round 2)', () => {
  const nets = [
    [['A', 'B', 0.25, 0.75], ['A', 'B', 0.5, 0.75], ['A', 'B', 0.75, 0.75]],
    [['A', 'B', 0.1, 1], ['A', 'C', 0.8, 1], ['B', 'C', 0.1, 1]],
    [['A', 'B', 0.05, 0.1], ['A', 'C', 0.95, 0.12], ['B', 'C', 0.6, 0.1], ['A', 'C', 0.3, 0.13], ['B', 'C', 0.7, 0.12]],
  ];
  const close = (a, b) => (a === b) || Math.abs(a - b) <= 1e-12 * Math.max(Math.abs(a), Math.abs(b));
  const bad = [];
  for (const net of nets) {
    const trts = [...new Set(net.flatMap(r => [r[0], r[1]]))].sort();
    const fitAt = s => N.AlmMultiplicativeNMA.fit(net.map(([a, b, y, se]) => ({ trtA: a, trtB: b, yi: y * s, sei: se * s })), trts);
    const f1 = fitAt(1);
    assert.equal(f1.ok, true);
    for (let k = -537; k <= 511; k += 2) {
      const s = 2 ** k;
      if (!net.every(r => { const w = 1 / ((r[3] * s) * (r[3] * s)); return w > 0 && w < Infinity; })) continue;
      const f = fitAt(s);
      const ok = f.ok && f.prefer === f1.prefer && close(f.Q, f1.Q) && close(f.phi, f1.phi) &&
        (f1.aicDiff === null ? f.aicDiff === null : Math.abs(f.aicDiff - f1.aicDiff) <= 1e-9) &&
        close(f.additive.tau2 / s / s, f1.additive.tau2) &&
        trts.slice(1).every(t => close(f.effects[t].estimate / s, f1.effects[t].estimate) && close(f.effects[t].seFE / s, f1.effects[t].seFE));
      if (!ok && bad.length < 8) bad.push(`${trts.length - 1}p x2^${k}: ${f.ok ? `prefer ${f.prefer}, Q ${f.Q}, est ${f.effects[trts[1]].estimate / s}` : f.error}`);
    }
  }
  assert.equal(bad.length, 0, bad.join('\n'));
});

// Codex/agy review of PR #827 (head 8f4d5557): rescaling by the sampling variances alone left the random-effects
// weights 1 / (v + tau2) far below main's 1e-14 pivot when tau2 >> v, so well-conditioned networks main fits were
// refused as "singular". The random-effects fit must be rescaled by its own variances v + tau2.
test('(7) tau2 >> v: the random-effects fit is not refused (Codex: SE 1e-8, effects 0, 1, 2)', () => {
  const rows = [0, 1, 2].map(yi => ({ trtA: 'A', trtB: 'B', yi, sei: 1e-8 }));
  const f = N.AlmMultiplicativeNMA.fit(rows, ['A', 'B']);
  assert.equal(f.ok, true, f.error);
  assert.ok(Math.abs(f.effects.B.estimate - 1) < 1e-12, String(f.effects.B.estimate));
  assert.ok(Math.abs(f.additive.tau2 - 1) < 1e-9, String(f.additive.tau2));
  for (const sei of [1e-8, 1e-40]) {
    const d = N.AlmMultiplicativeNMA._buildDesign(tref.rows.map(r => ({ trtA: r.trtA, trtB: r.trtB, yi: r.yi, sei })), tref.treatments);
    const t2 = N.AlmMultiplicativeNMA._tau2_PM(d.X, d.y, d.v), df = d.y.length - d.p;
    const Q = N.AlmMultiplicativeNMA._fitWLS(d.X, d.y, d.v, t2).Q;
    assert.ok(t2 > 0 && Math.abs(Q - df) <= 1e-9 * df, `SE ${sei}: tau2 ${t2}, Q ${Q}, df ${df}`);
    const rows = tref.rows.map((r, i) => ({ trtA: r.trtA, trtB: r.trtB, yi: r.yi, sei, study: i, _label: r.study }));
    const studies = tref.rows.map(r => ({ label: r.study, cov: { age: r.age } }));
    const tr = N.AlmTransportedNMA.run({ studies, rows, treatments: tref.treatments, target: tref.target, higherIsBetter: true });
    assert.equal(tr.ok, true, `transported NMA, SE ${sei}: ${tr.error}`);
  }
});
// agy review of PR #827: the log-likelihood ran on unscaled numbers, so (y - fit)^2 overflowed at x2^511 and
// phiML * v underflowed at x2^-511 while every input was a normal double; the AIC verdict came out "degenerate".
test('(7) AIC verdict where (y - fit)^2 overflows or phiML * v underflows (agy)', () => {
  const big = [...Array(9)].map(() => ({ trtA: 'A', trtB: 'B', yi: 0, sei: 1 })).concat([{ trtA: 'A', trtB: 'B', yi: 6, sei: 1 }]);
  const small = [0, 1e-8, 0].map(yi => ({ trtA: 'A', trtB: 'B', yi, sei: 1 }));
  const bad = [];
  for (const [name, rows, k] of [['big', big, 511], ['small', small, -511]]) {
    const f1 = N.AlmMultiplicativeNMA.fit(rows, ['A', 'B']);
    const s = 2 ** k, f = N.AlmMultiplicativeNMA.fit(rows.map(r => ({ ...r, yi: r.yi * s, sei: r.sei * s })), ['A', 'B']);
    if (!f.ok || f.prefer !== f1.prefer || !(Math.abs(f.aicDiff - f1.aicDiff) <= 1e-9 * Math.max(1, Math.abs(f1.aicDiff))))
      bad.push(`${name} x2^${k}: ok ${f.ok}, prefer ${f.prefer} (x1 ${f1.prefer}), aicDiff ${f.aicDiff} (x1 ${f1.aicDiff})`);
  }
  assert.equal(bad.length, 0, bad.join('\n'));
});
// Codex review of PR #827: the new variance refusal names the treatment, and the page put the error into innerHTML.
test('(7) the page escapes a fit error before it goes into the table', () => {
  const html = readFileSync(new URL('multiplicative-nma/index.html', root), 'utf8');
  assert.doesNotMatch(html, /Could not fit: " \+ res\.error/, "raw res.error in innerHTML");
  assert.match(html, /Could not fit: " \+ esc\(res\.error\)/);
});

// Codex review of c7aae775: mixed precision. The common-effect matrix (weights 1e16 and 1e30) is ill conditioned, but the
// random-effects matrix at tau2 ~ 0.5 is about diag(4, 2), so the refit is judged on the matrix actually solved.
// Exact answer: A-C is one contrast of 0, so C = 0; A-B holds 0 and 1 with equal SEs, so B = 0.5; Q(tau2) = df = 1 at
// tau2 = 0.5 - 1e-16.
test('(7) mixed precision: a well-conditioned random-effects fit is not refused for its common-effect weights', () => {
  for (const s of [1, 1e8, 1e-8]) {
    const rows = [['A', 'B', 0, 1e-8], ['A', 'C', 0, 1e-15], ['A', 'B', 1, 1e-8]]
      .map(([trtA, trtB, yi, sei]) => ({ trtA, trtB, yi: yi * s, sei: sei * s }));
    const f = N.AlmMultiplicativeNMA.fit(rows, ['A', 'B', 'C']);
    assert.equal(f.ok, true, `x${s}: ${f.error}`);
    assert.ok(Math.abs(f.effects.B.estimate / s - 0.5) < 1e-12 && Math.abs(f.effects.C.estimate / s) < 1e-12, `x${s}: ${JSON.stringify(f.effects)}`);
    assert.ok(Math.abs(f.additive.tau2 / (s * s) - 0.5) < 1e-9, `x${s}: tau2 ${f.additive.tau2}`);
  }
});
