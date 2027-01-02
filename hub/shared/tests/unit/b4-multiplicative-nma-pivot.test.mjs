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
// Exact reference that depends on no solver: the weighted least squares fit in rational arithmetic (BigInt fractions)
// on exactly the doubles the page works with (y, v = fl(se * se), tau2), rounded to double only at the end.
const gcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
const F = (n, d = 1n) => { if (d < 0n) { n = -n; d = -d; } const g = gcd(n, d) || 1n; return [n / g, d / g]; };
const fr = x => {                                           // a double as an exact fraction
  const dv = new DataView(new ArrayBuffer(8)); dv.setFloat64(0, x);
  const hi = dv.getUint32(0), lo = dv.getUint32(4), ex = (hi >>> 20) & 0x7ff;
  let m = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo), e = -1074;
  if (ex) { m |= 1n << 52n; e = ex - 1075; }
  if (hi >>> 31) m = -m;
  return e >= 0 ? F(m << BigInt(e)) : F(m, 1n << BigInt(-e));
};
const fadd = (a, b) => F(a[0] * b[1] + b[0] * a[1], a[1] * b[1]), fsub = (a, b) => F(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
const fmul = (a, b) => F(a[0] * b[0], a[1] * b[1]), fdiv = (a, b) => F(a[0] * b[1], a[1] * b[0]);
const fnum = a => {                                         // nearest double (to 2^-60 relative)
  if (a[0] === 0n) return 0;
  const neg = a[0] < 0n, n = neg ? -a[0] : a[0], sh = a[1].toString(2).length - n.toString(2).length + 64;
  const q = Number(sh >= 0 ? (n << BigInt(sh)) / a[1] : n / (a[1] << BigInt(-sh))), h = Math.trunc(-sh / 2);
  return (neg ? -q : q) * 2 ** h * 2 ** (-sh - h);
};
// rows [{trtA, trtB, yi, sei}], treatments (reference first), tau2 (double): { beta, se (common-effect SE at tau2), Q }
function exactWLS(rows, trts, tau2 = 0) {
  const p = trts.length - 1, idx = Object.fromEntries(trts.map((t, i) => [t, i]));
  const A = [...Array(p)].map(() => [...Array(2 * p + 1)].map(() => [0n, 1n]));
  const D = rows.map(r => {
    const x = Array(p).fill(0);
    if (idx[r.trtA] > 0) x[idx[r.trtA] - 1] = -1;
    if (idx[r.trtB] > 0) x[idx[r.trtB] - 1] = 1;
    return { x, y: fr(r.yi), w: fdiv([1n, 1n], fadd(fr(r.sei * r.sei), fr(tau2))) };
  });
  for (const { x, y, w } of D) for (let j = 0; j < p; j++) {
    if (!x[j]) continue;
    A[j][2 * p] = fadd(A[j][2 * p], fmul([BigInt(x[j]), 1n], fmul(w, y)));
    for (let k = 0; k < p; k++) if (x[k]) A[j][k] = fadd(A[j][k], fmul([BigInt(x[j] * x[k]), 1n], w));
  }
  for (let j = 0; j < p; j++) A[j][p + j] = [1n, 1n];
  for (let c = 0; c < p; c++) {                              // Gauss-Jordan on [X'WX | I | X'Wy]: exact, any nonzero pivot
    const pr = A.findIndex((row, r) => r >= c && row[c][0] !== 0n);
    if (pr < 0) throw new Error('exactly singular');
    [A[c], A[pr]] = [A[pr], A[c]];
    const piv = A[c][c];
    A[c] = A[c].map(z => fdiv(z, piv));
    for (let r = 0; r < p; r++) if (r !== c && A[r][c][0] !== 0n) { const f = A[r][c]; A[r] = A[r].map((z, q) => fsub(z, fmul(f, A[c][q]))); }
  }
  const beta = A.map(row => row[2 * p]);
  let Q = [0n, 1n];
  for (const { x, y, w } of D) {
    let r = y;
    for (let j = 0; j < p; j++) if (x[j]) r = x[j] > 0 ? fsub(r, beta[j]) : fadd(r, beta[j]);
    Q = fadd(Q, fmul(w, fmul(r, r)));
  }
  return { beta: beta.map(fnum), se: A.map((row, j) => Math.sqrt(fnum(row[p + j]))), Q: fnum(Q) };
}
test('(0) the exact rational reference reproduces netmeta on the reference networks', () => {
  for (const name of ['four', 'three']) {
    const R = refCase(name, 1), ex = exactWLS(rowsOf(ref.networks[name], 1), R.treatments), bad = [];
    compare(bad, 'Q', ex.Q, R.Q);
    R.treatments.forEach((t, i) => { if (i) { compare(bad, `${t} estimate`, ex.beta[i - 1], R.estimate[i]); compare(bad, `${t} SE`, ex.se[i - 1], R.se_fe[i]); } });
    assert.equal(bad.length, 0, `${name}: ` + bad.join('; '));
  }
});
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

test('(6i) smallest sampling weight in [0.5, 2): every decision and every output identical to origin/main, but for the additive likelihood', { skip: mainSkip }, () => {
  const bad = [];
  const nets = CORPUS.concat(['four', 'three'].map(name => ({ rows: rowsOf(ref.networks[name], 1), trts: refCase(name, 1).treatments })));
  let fitted = 0, refit = 0;
  for (const c of nets) {
    const h = N.AlmMultiplicativeNMA.fit(c.rows, c.trts), m = MAIN.fit(c.rows, c.trts);
    if (h.ok && m.ok) fitted++;
    // disconnected networks are refused structurally; main's rounding-error pivot fitted some of them (meaningless output)
    if (!h.ok && /singular/.test(h.error) && m.ok && !connectedRows(c.rows, c.trts)) continue;
    // Main also refuses a random-effects fit whose weights fall below its pivot only because tau2 >> v. The page refits
    // that one (in the spanning-tree basis when the common-effect matrix is ill conditioned: section (8b)); its tau2
    // must then solve main's own equation, Q(tau2) = df (Q in exact arithmetic), or be 0 with Q(0) <= df.
    if (h.ok && !m.ok && /singular/.test(m.error)) {
      const df = h.n - h.p, Q = exactWLS(c.rows.filter(r => r.trtA !== r.trtB), c.trts, h.additive.tau2).Q;
      if (h.additive.tau2 > 0 ? Math.abs(Q - df) <= 1e-6 * df : Q <= df) { refit++; continue; }
    }
    // The additive model's AIC is now taken at its maximum likelihood instead of at the Paule-Mandel tau2, so these fields
    // may move, in one direction only: that likelihood can only rise. Everything else stays identical.
    if (h.ok && m.ok && h.additive.logLik !== null && m.additive.logLik !== null &&
        !(h.additive.logLik >= m.additive.logLik - 1e-9 * Math.max(1, Math.abs(m.additive.logLik)))) bad.push('lower likelihood: ' + JSON.stringify(c.rows).slice(0, 140));
    const rest = f => (f.ok ? JSON.stringify({ ...f, aicDiff: f.aicDiff === null, prefer: f.aicDiff === null ? f.prefer : 0, additive: { tau2: f.additive.tau2 } }) : JSON.stringify(f));
    if (rest(h) !== rest(m)) bad.push(JSON.stringify(c.rows).slice(0, 160));
  }
  assert.ok(refit <= 12, `${refit} refits main refuses`);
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

// Main refuses it only because its tau2 search starts at a tau2 whose weights fall below the absolute pivot; #827 kept
// that refusal with a conditioning gate, because the common-effect fit by the normal equations is wrong here (Q 4e18;
// the exact Q is 0.0842). The page now solves such a network in the spanning-tree basis (section (8b)), so it is
// fitted, and correctly: every number against the exact rational fit of the same doubles.
test('(6iii) agy round 5 #1 (heavy pairs C-D, E-F hung off B): main refuses it at x1; the page fits it at every scale with the exact answer', () => {
  const rows = [{ trtA: 'A', trtB: 'B', yi: 0.1, sei: 0.3 }, { trtA: 'C', trtB: 'D', yi: 0.2, sei: 1e-10 },
    { trtA: 'B', trtB: 'C', yi: 0.3, sei: 0.9 }, { trtA: 'B', trtB: 'D', yi: 0.4, sei: 1.1 },
    { trtA: 'E', trtB: 'F', yi: 0.5, sei: 1.1e-10 }, { trtA: 'B', trtB: 'E', yi: 0.6, sei: 0.9 }, { trtA: 'B', trtB: 'F', yi: 0.7, sei: 1.1 }];
  const T = ['A', 'B', 'C', 'D', 'E', 'F'];
  if (MAIN) assert.equal(MAIN.fit(rows, T).ok, false, 'main refuses it at x1');
  const bad = [];
  for (const s of [1e-8, 2 ** -26, 1, 2 ** 26, 1e8, 2 ** 400, 2 ** -400]) {
    const rs = rows.map(r => ({ ...r, yi: r.yi * s, sei: r.sei * s })), f = N.AlmMultiplicativeNMA.fit(rs, T), ex = exactWLS(rs, T);
    if (!f.ok) { bad.push(`x${s}: refused: ${f.error}`); continue; }
    compare(bad, `x${s} Q`, f.Q, ex.Q, 1e-7);
    T.slice(1).forEach((t, i) => { compare(bad, `x${s} ${t} estimate`, f.effects[t].estimate, ex.beta[i]); compare(bad, `x${s} ${t} seFE`, f.effects[t].seFE, ex.se[i]); });
    if (f.additive.tau2 !== 0 || f.prefer !== 'multiplicative') bad.push(`x${s}: tau2 ${f.additive.tau2} (Q < df: 0), prefer ${f.prefer}`);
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

// ---------------------------------------------------------------- (8) follow-up to PR #827: extreme magnitudes
// (8a) Summed weights overflow. Every single weight is finite, and the rescaling of #827 puts the SMALLEST weight in
// [0.5, 2), but the others can then lie near the top of the double range (SE near 1e-154 beside an SE near 1: weight
// near 1e308), where their SUM in X'WX is Infinity. The page then returned ok: true with estimate 0 and SE 0 for that
// arm and a Q that left its studies out (as main does). Such a fit is now made by the spanning-tree solver (8b), which
// forms its sums on scaled weights. A star network has independent arms, so each arm must give
// exactly what it gives at unit scale: reference = the same network with the A-C arm at SE 1 (netmeta 3.7.0 common
// effect: B 0.3, SE 0.70710678; C 0.31875, SE 0.35355339; Q 0.2046875, df 8).
const STAR_C = [0.2, 0.4, 0.3, 0.25, 0.35, 0.1, 0.5, 0.45];
const star = (e, s) => [{ trtA: 'A', trtB: 'B', yi: 0.5 * s, sei: s }, { trtA: 'A', trtB: 'B', yi: 0.1 * s, sei: s }]
  .concat(STAR_C.map(y => ({ trtA: 'A', trtB: 'C', yi: y * e * s, sei: e * s })));
test('(8a) weights whose sum overflows (SE near 1e-154 beside SE 1): each arm as at unit scale', () => {
  const T = ['A', 'B', 'C'], f1 = N.AlmMultiplicativeNMA.fit(star(1, 1), T), bad = [];
  assert.equal(f1.ok, true);
  assert.ok(Math.abs(f1.effects.C.estimate - 0.31875) < 1e-14 && Math.abs(f1.effects.C.seFE - Math.sqrt(1 / 8)) < 1e-14 && Math.abs(f1.Q - 0.2046875) < 1e-13, 'unit-scale reference');
  const close = (a, b) => a === b || Math.abs(a - b) <= 1e-12 * Math.max(Math.abs(a), Math.abs(b));
  for (const e of [1e-150, 2 ** -511, 1.5e-154, 2e-154, 2 ** -509]) for (const s of [1, 2 ** 256, 1e77, 2 ** 498]) {
    const rows = star(e, s);
    if (!rows.every(r => { const v = r.sei * r.sei, w = 1 / v; return v < Infinity && w < Infinity && w > 0; })) continue;
    const f = N.AlmMultiplicativeNMA.fit(rows, T), at = `SE ${e} beside 1, x${s}`;
    if (!f.ok) { bad.push(`${at}: refused: ${f.error}`); continue; }
    const got = [f.effects.B.estimate / s, f.effects.B.seFE / s, f.effects.B.se / s, f.effects.C.estimate / s / e, f.effects.C.seFE / s / e, f.effects.C.se / s / e,
      f.effects.C.ciLo / s / e, f.effects.C.ciHi / s / e, f.Q, f.phi, f.additive.tau2];
    const want = [f1.effects.B.estimate, f1.effects.B.seFE, f1.effects.B.se, f1.effects.C.estimate, f1.effects.C.seFE, f1.effects.C.se,
      f1.effects.C.ciLo, f1.effects.C.ciHi, f1.Q, f1.phi, f1.additive.tau2];
    if (!got.every((g, i) => close(g, want[i]))) bad.push(`${at}: [B est, seFE, se, C est, seFE, se, lo, hi, Q, phi, tau2] = ${got.join(', ')}`);
    if (f.prefer !== f1.prefer || !(Math.abs(f.aicDiff - f1.aicDiff) <= 1e-9 * Math.abs(f1.aicDiff))) bad.push(`${at}: prefer ${f.prefer} (unit ${f1.prefer}), dAIC ${f.aicDiff} (unit ${f1.aicDiff})`);
  }
  assert.equal(bad.length, 0, `${bad.length} differ from unit scale (first is expected [${[0.3, Math.SQRT1_2, '..', 0.31875, Math.sqrt(1 / 8)].join(', ')} ..]):\n  ` + bad.slice(0, 6).join('\n  '));
});
// The same with the heavy contrasts coupled (a triangle B-C-D, twelve contrasts with SE 2e-154, linked to A by two
// contrasts with SE ~1): the arms are not independent, so the reference is the exact rational fit of the same doubles.
test('(8a) weights whose sum overflows, heavy contrasts in a loop: equal to the exact fit at every scale', () => {
  const T = ['A', 'B', 'C', 'D'], e = 2e-154, bad = [];
  const net = s => [['A', 'B', 0.5, 1], ['A', 'B', 0.2, 1.1]].concat([1, 3, 2, 2.5].flatMap((y, i) => [['B', 'C', y * e, e], ['C', 'D', (y - 0.5) * e, e * (1 + i / 8)], ['B', 'D', (2 * y + 1) * e, e]]))
    .map(([trtA, trtB, yi, sei]) => ({ trtA, trtB, yi: yi * s, sei: sei * s }));
  for (const s of [1, 2 ** 100, 1e100, 2 ** 498]) {
    const f = N.AlmMultiplicativeNMA.fit(net(s), T), ex = exactWLS(net(s), T);
    if (!f.ok) { bad.push(`x${s}: refused: ${f.error}`); continue; }
    compare(bad, `x${s} Q`, f.Q, ex.Q, 1e-7);
    T.slice(1).forEach((t, i) => { compare(bad, `x${s} ${t} estimate`, f.effects[t].estimate, ex.beta[i]); compare(bad, `x${s} ${t} seFE`, f.effects[t].seFE, ex.se[i]); });
  }
  assert.equal(bad.length, 0, bad.slice(0, 8).join('\n'));
});
test('(8a) a weighted sum that is outside the double range even after rescaling is refused, not returned as 0 or NaN', () => {
  // z = y / SE = 1e200: w * y is 1e354 in any units. Nothing finite can be reported.
  const f = N.AlmMultiplicativeNMA.fit([{ trtA: 'A', trtB: 'B', yi: 0.5, sei: 1 }, { trtA: 'A', trtB: 'C', yi: 1e50, sei: 1e-150 }, { trtA: 'A', trtB: 'C', yi: 2e50, sei: 1e-150 }], ['A', 'B', 'C']);
  assert.equal(f.ok, false, JSON.stringify(f.effects));
  assert.doesNotMatch(f.error, /is the network connected/);
});

// (8b) The conditioning gate. A random-effects fit with tau2 >> v is refitted on its own scale (#827), but only when
// the COMMON-effect normal matrix had a condition number below 1e12; otherwise the network was refused as "singular".
// Chain A-B (SE 1e-8), B-C (SE 1e-15), effects 0 and 1 on each edge (condition number 4e14): main fits it (B 0.5,
// C 1, tau2 0.5; exact: each edge holds 0 and 1 with equal SEs, and Q(tau2) = 2 * 0.5 / (v + tau2) = df = 2 at
// tau2 = 0.5 - v). The page must fit it at every scale -- and with the right numbers: main's own normal equations
// give B 0.5033 at x1e8 (SE 7e-9), so the fit is made in a basis the weights cannot spoil (maximum-weight spanning
// tree). netmeta 3.7.0 refuses this network ("system is exactly singular"), so the reference is the exact rational fit.
test('(8b) chain with SEs 1e-8 and 1e-15, tau2 0.5: fitted at every scale, as main fits it at x1', () => {
  const net = s => [['A', 'B', 0, 1e-8], ['A', 'B', 1, 1e-8], ['B', 'C', 0, 1e-15], ['B', 'C', 1, 1e-15]].map(([trtA, trtB, yi, sei]) => ({ trtA, trtB, yi: yi * s, sei: sei * s }));
  const T = ['A', 'B', 'C'], bad = [];
  if (MAIN) {                                               // needs full history (see mainSkip); the rest does not
    const m = MAIN.fit(net(1), T);
    assert.equal(m.ok, true, 'main fits it at x1 (test premise)');
    assert.ok(Math.abs(m.additive.tau2 - 0.5) < 1e-9 && Math.abs(m.effects.C.estimate - 1) < 1e-9 && m.prefer === 'additive', 'main: tau2 0.5, C 1, additive');
  }
  for (const s of [1, 1e8, 1e-8, 2 ** 300, 2 ** -300]) {
    const f = N.AlmMultiplicativeNMA.fit(net(s), T);
    if (!f.ok) { bad.push(`x${s}: refused: ${f.error}`); continue; }
    if (!(Math.abs(f.effects.B.estimate / s - 0.5) < 1e-9 && Math.abs(f.effects.C.estimate / s - 1) < 1e-9 && Math.abs(f.additive.tau2 / s / s - 0.5) < 1e-9 && f.prefer === 'additive'))
      bad.push(`x${s}: B ${f.effects.B.estimate / s}, C ${f.effects.C.estimate / s}, tau2 ${f.additive.tau2 / s / s}, prefer ${f.prefer}`);
    const ex = exactWLS(net(s), T);
    compare(bad, `x${s} Q`, f.Q, ex.Q);
    compare(bad, `x${s} B seFE`, f.effects.B.seFE, ex.se[0]);
    compare(bad, `x${s} C seFE`, f.effects.C.seFE, ex.se[1]);
  }
  assert.equal(bad.length, 0, bad.join('\n'));
});
// Wherever main fits and the page accepts the common-effect fit, the page fits too, with a tau2 that solves
// Q(tau2) = df in exact arithmetic. The networks #827 refused through the gate (condition number 1e12 or more; solved
// in the spanning-tree basis now) must also give the exact common-effect estimates, SEs and Q -- main's own numbers
// are not that (its normal equations lose up to all digits there). The networks #827 already fitted keep main's
// arithmetic (Known limits). 400 seeded networks (chains, stars, loops over 3-5 treatments) with SEs from 1e-6 to
// 1e-18 and effects of order 1; reference: exact rational arithmetic.
test('(8b) tau2 above every sampling variance: never refused where main fits, and equal to the exact fit', () => {
  let seed = 827001; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bad = []; let both = 0, feRefused = 0, tree = 0;
  for (let c = 0; c < 400; c++) {
    const p = 2 + c % 3, T = ['A', 'B', 'C', 'D', 'E'].slice(0, p + 1), rows = [];
    const add = (a, b) => rows.push({ trtA: T[a], trtB: T[b], yi: Math.round(rnd() * 400 - 200) / 100, sei: Math.pow(10, -6 - 12 * rnd()) });
    for (let i = 1; i <= p; i++) { const a = c % 2 ? 0 : i - 1; add(a, i); add(a, i); }
    for (let i = 0; i < c % 4; i++) { const a = Math.floor(rnd() * (p + 1)); let b = Math.floor(rnd() * p); if (b >= a) b++; add(a, b); }
    const m = MAIN ? MAIN.fit(rows, T) : null;              // without full history: only the comparison with the exact fit
    if (m && (!m.ok || !(m.additive.tau2 > 1e-10))) continue;
    const d = N.AlmMultiplicativeNMA._buildDesign(rows, T), show = JSON.stringify(rows.map(r => [r.trtA + r.trtB, r.yi, r.sei]));
    try { N.AlmMultiplicativeNMA._fitWLS(d.X, d.y, d.v, 0); } catch (e) { feRefused++; continue; }   // out of scope: see Known limits
    const f = N.AlmMultiplicativeNMA.fit(rows, T);
    if (!f.ok) { if (m) bad.push(`refused (${f.error}): ${show}`); continue; }
    if (!(f.additive.tau2 > 0)) continue;
    both++;
    const b0 = bad.length, df = f.n - f.p;
    if (N.AlmMultiplicativeNMA._reFit && N.AlmMultiplicativeNMA._reFit(d.X, d.y, d.v).accurate) {
      const ex = exactWLS(rows, T);
      tree++;
      compare(bad, 'Q', f.Q, ex.Q, 1e-7);
      T.slice(1).forEach((t, i) => {
        if (!(Math.abs(f.effects[t].estimate - ex.beta[i]) <= 1e-9)) bad.push(`${t} estimate: page ${f.effects[t].estimate}, exact ${ex.beta[i]}`);
        compare(bad, `${t} seFE`, f.effects[t].seFE, ex.se[i]);
      });
    }
    const Qt = exactWLS(rows, T, f.additive.tau2).Q;
    if (!(f.additive.tau2 > 0 && Math.abs(Qt - df) <= 1e-7 * df)) bad.push(`tau2 ${f.additive.tau2}: exact Q(tau2) ${Qt}, df ${df}`);
    if (bad.length > b0) bad.push(`  ^ ${show}`);
  }
  assert.ok(both > 150 && feRefused < 40 && tree >= 10, `${both} networks fitted by both (${tree} in the tree basis), ${feRefused} refused at the common-effect fit`);
  assert.equal(bad.length, 0, `${bad.length} lines:\n  ` + bad.slice(0, 8).join('\n  '));
});
// The refit is no longer gated; a disconnected design is still refused in it.
test('(8b) tau2 >> v with a disconnected design is still refused', () => {
  const d = N.AlmMultiplicativeNMA._buildDesign([['A', 'B', 0, 1e-8], ['A', 'B', 1, 1e-8], ['C', 'D', 0, 1e-8], ['C', 'D', 1, 1e-8]].map(([trtA, trtB, yi, sei]) => ({ trtA, trtB, yi, sei })), ['A', 'B', 'C', 'D']);
  assert.throws(() => N.AlmMultiplicativeNMA._fitWLS(d.X, d.y, d.v, 0.5), /singular network design/);
});

// (8c) The transported-NMA engine takes tau2 and the fit at tau2 from the same solver (_reFit), so the chain of (8b)
// is fitted there too (random-effects estimates: B 0.5, C 1, tau2 0.5; SEs sqrt(0.25), sqrt(0.5)). A browser can hold
// an older cached shared/multiplicative-nma.js beside a new transported-nma-v1.js: without _reFit the engine must
// still fit as it did, not fail with "_reFit is not a function".
test('(8c) transported NMA fits the chain with SEs 1e-8 and 1e-15; without _reFit it falls back to _tau2_PM and _fitWLS', () => {
  const chain = [['A', 'B', 0, 1e-8], ['A', 'B', 1, 1e-8], ['B', 'C', 0, 1e-15], ['B', 'C', 1, 1e-15]].map(([trtA, trtB, yi, sei], i) => ({ trtA, trtB, yi, sei, study: i }));
  const f = N.AlmTransportedNMA.fit(chain, ['A', 'B', 'C'], null);
  assert.equal(f.ok, true, f.error);
  assert.ok(Math.abs(f.tau2 - 0.5) < 1e-9 && Math.abs(f.effects.B.estimate - 0.5) < 1e-9 && Math.abs(f.effects.C.estimate - 1) < 1e-9, JSON.stringify(f.effects));
  assert.ok(Math.abs(f.effects.B.se - 0.5) < 1e-9 && Math.abs(f.effects.C.se - Math.SQRT1_2) < 1e-9, JSON.stringify(f.effects));
  const old = engines();
  delete old.AlmMultiplicativeNMA._reFit;
  const rows = tref.rows.map((r, i) => ({ trtA: r.trtA, trtB: r.trtB, yi: r.yi, sei: r.sei, study: i, _label: r.study }));
  const a = N.AlmTransportedNMA.fit(rows, tref.treatments, null), b = old.AlmTransportedNMA.fit(rows, tref.treatments, null);
  assert.equal(b.ok, true, b.error);
  assert.equal(JSON.stringify(b), JSON.stringify(a));
});

// agy review of #982: the tree solver was rescaled by the sampling variances alone, so with tau2 >> v its weights
// 1 / (v + tau2) were subnormal and the random-effects covariance overflowed to Infinity (ok: true, SE Infinity).
// Exact: Q(0) = 7.2e307, tau2 = 3.6e107 = (1.2e54)^2 / 4 - v, cov = [[tau2 / 2, tau2 / 2], [tau2 / 2, tau2]].
test('(8d) tree solver with tau2 >> v: rescaled by its own variances, finite covariance (agy)', () => {
  const rows = [['A', 'B', 0, 1e-100], ['A', 'B', 1.2e54, 1e-100], ['B', 'C', 0, 1e-107], ['B', 'C', 0, 1e-107]].map(([trtA, trtB, yi, sei], i) => ({ trtA, trtB, yi, sei, study: i }));
  const T = ['A', 'B', 'C'], d = N.AlmMultiplicativeNMA._buildDesign(rows, T), r = N.AlmMultiplicativeNMA._reFit(d.X, d.y, d.v), bad = [];
  assert.equal(r.accurate, true, 'test premise: solved in the tree basis');
  compare(bad, 'tau2', r.tau2, 3.6e107);
  compare(bad, 'cov BB', r.fit.cov[0][0], 1.8e107); compare(bad, 'cov BC', r.fit.cov[0][1], 1.8e107); compare(bad, 'cov CC', r.fit.cov[1][1], 3.6e107);
  compare(bad, 'beta B', r.fit.beta[0], 0.6e54); compare(bad, 'beta C', r.fit.beta[1], 0.6e54);
  const big = N.AlmMultiplicativeNMA._fitTree(d.X, d.y, d.v, 1e110), ex = exactWLS(rows, T, 1e110);
  compare(bad, 'tau2 1e110: Q', big.Q, ex.Q); compare(bad, 'tau2 1e110: SE B', Math.sqrt(big.cov[0][0]), ex.se[0]); compare(bad, 'tau2 1e110: SE C', Math.sqrt(big.cov[1][1]), ex.se[1]);
  const tr = N.AlmTransportedNMA.fit(rows, T, null);
  assert.equal(tr.ok, true, tr.error);
  compare(bad, 'transported SE B', tr.effects.B.se, Math.sqrt(1.8e107)); compare(bad, 'transported SE C', tr.effects.C.se, 6e53);
  assert.equal(bad.length, 0, bad.join('\n'));
});
