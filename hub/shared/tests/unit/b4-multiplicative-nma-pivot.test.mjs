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

// Codex review round 5 of PR #827: weights near the top of the double range (SE 1e-154: weight 1e308) are finite and
// the matrix [[1e308, -1], [-1, 1e308]] is well-conditioned, but summing a component's rows overflowed to Infinity and
// NaN, which refused it as "singular". Main fits it (B = C = 0, Q = 0). Same with SEs 1e-146, 1e-146, 1e8 at x1e-8.
test('(5) weights near the top of the double range: the connectivity sums do not overflow (Codex round 5)', () => {
  const bad = [];
  const cases = [[[1e-154, 1e-154, 1], [1]], [[1e-146, 1e-146, 1e8], [1e-8, 1, 1e8]]];
  for (const [ses, scales] of cases) for (const s of scales) {
    const rows = [{ trtA: 'A', trtB: 'B', yi: 0, sei: ses[0] * s }, { trtA: 'A', trtB: 'C', yi: 0, sei: ses[1] * s },
      { trtA: 'B', trtB: 'C', yi: 0, sei: ses[2] * s }];
    const f = N.AlmMultiplicativeNMA.fit(rows, ['A', 'B', 'C']);
    if (!f.ok) { bad.push(`SEs ${ses} x${s} refused: ${f.error}`); continue; }
    if (f.effects.B.estimate !== 0 || f.effects.C.estimate !== 0) bad.push(`SEs ${ses} x${s}: B ${f.effects.B.estimate}, C ${f.effects.C.estimate}`);
  }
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
