// nma-dose-response-app: pins for the fault classes of the dosresmeta 2.2.0 register (24 Dec 2026 check, lane l3).
// The page does not show these specific faults on the tested inputs. Nothing here is a statement about the R package.
// Every reference is computed by hand in this file (weighted / generalised least squares, Gauss-Jordan).
// The page's own scripts run in a Node vm (nma-dose-response-app/tests/p61_page.cjs); app.js is the source under test.
// Not pinned here because the page does show the fault (separate draft fixes): free baseline with Reference "None"
// (row order), an Emax fit at its ED50 search limit (row order, dose unit), the bus import (shared reference arm),
// and the log-linear model with Free baseline off (dose unit; draft #1583, stated on the page).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const PAGE = fileURLToPath(new URL('../../../../nma-dose-response-app/', import.meta.url));
const { loadPage } = require(PAGE + 'tests/p61_page.cjs');

const RICH = [['S1', 'Placebo', 0, 0, 0.10], ['S1', 'A', 5, 0.28, 0.12], ['S1', 'D', 5, 0.15, 0.12], ['S2', 'Placebo', 0, 0.02, 0.11], ['S2', 'A', 10, 0.49, 0.13],
  ['S3', 'Placebo', 0, -0.03, 0.10], ['S3', 'D', 10, 0.30, 0.14], ['S3', 'A', 40, 1.30, 0.15], ['S4', 'Placebo', 0, 0.01, 0.09], ['S4', 'A', 20, 0.66, 0.12], ['S4', 'D', 20, 0.41, 0.13],
  ['S5', 'Placebo', 0, 0.04, 0.10], ['S5', 'A', 30, 0.35, 0.14], ['S5', 'D', 40, 0.52, 0.12]];
const HEAD = 'study,treatment,dose,effect,se\n';
async function run(rows, s = {}, k = 1) {
  const p = await loadPage(PAGE);
  const d = p.document;
  d.getElementById('csvInput').value = typeof rows === 'string' ? rows : HEAD + rows.map(r => [r[0], r[1], r[2] * k, r[3], r[4]].join(',')).join('\n');
  d.getElementById('modelSelect').value = s.model || 'log_linear';
  d.getElementById('baselineToggle').checked = !!s.fb;
  d.getElementById('randomEffectsToggle').checked = !!s.tau2;
  if (s.tau2) d.getElementById('tau2Method').value = s.tau2;
  d.getElementById('multiArmToggle').checked = false;
  if (s.ref !== undefined) d.getElementById('referenceSelect').value = s.ref;
  d.getElementById('targetDose').value = String((s.target || 20) * k);
  d.getElementById('parseCsv').click();
  const st = p.ctx.__p61.state;
  const pred = (t, dose) => p.ctx.__p61.predictModel(st.fits[t], dose * k);
  const kind = t => { const f = st.fits[t]; return f.model + (f.powers ? JSON.stringify(f.powers) : '') + (f.knots ? ':' + f.knots.length : ''); };
  return { st, d, pred, kind, sig: { q: st.globalQ, df: st.residualDf, tau2: st.globalTau2, kinds: ['A', 'D'].map(t => (st.fits[t] ? kind(t) : null)),
    preds: ['A', 'D'].flatMap(t => (st.fits[t] ? [3, 5, 10, 20, 33, 40].map(x => pred(t, x)) : [])) } };
}
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg}: ${a} vs ${b}`);
function same(a, b, tol, label) {
  assert.deepEqual(b.kinds, a.kinds, `${label}: curve types`);
  assert.equal(b.df, a.df, `${label}: df`);
  close(b.q, a.q, tol, `${label}: Q`);
  close(b.tau2, a.tau2, tol, `${label}: tau2`);
  a.preds.forEach((v, i) => close(b.preds[i], v, tol, `${label}: prediction ${i}`));
}
function solve(A, b) {
  const n = A.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]];
    for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}

// ---- class a: row order ----
for (const s of [{ model: 'log_linear' }, { model: 'fp' }, { model: 'rcs' }, { model: 'auto' }, { model: 'fp', tau2: 'reml' }, { model: 'rcs', tau2: 'dl' }]) {
  test(`a. row order (${s.model}${s.tau2 ? ', random effects ' + s.tau2 : ''}): reversed, interleaved and placebo-last rows give the same Q, df, tau2, curve types and predictions`, async () => {
    const base = (await run(RICH, s)).sig;
    assert.ok(base.preds.length === 12 && base.preds.every(Number.isFinite), 'both curves fitted');
    same(base, (await run(RICH.slice().reverse(), s)).sig, 1e-9, 'reversed');
    same(base, (await run([7, 0, 13, 3, 10, 5, 1, 12, 8, 2, 11, 6, 4, 9].map(i => RICH[i]), s)).sig, 1e-9, 'interleaved studies');
    same(base, (await run(RICH.filter(r => r[1] !== 'Placebo').concat(RICH.filter(r => r[1] === 'Placebo')), s)).sig, 1e-9, 'placebo rows last');
  });
}

// ---- class b: predictions do not depend on the target dose or on the plotted range ----
test('b. a predicted value does not depend on the target dose asked for, nor on the dose range that is plotted (fractional polynomial, spline)', async () => {
  for (const model of ['fp', 'rcs']) {
    const a = await run(RICH, { model, target: 20 }), b = await run(RICH, { model, target: 37 });
    // an unrelated treatment in its own study stretches the plotted dose range to 1000
    const c = await run(RICH.concat([['S9', 'Placebo', 0, 0, 0.1], ['S9', 'Z', 1000, 0.5, 0.1]]), { model, target: 20 });
    for (const dose of [10, 25, 40]) for (const t of ['A', 'D']) {
      close(b.pred(t, dose), a.pred(t, dose), 1e-12, `${model} ${t} at ${dose}: other target dose`);
      close(c.pred(t, dose), a.pred(t, dose), 1e-9, `${model} ${t} at ${dose}: wider plotted range`);
    }
  }
});

// ---- class c: dose unit ----
for (const s of [{ model: 'fp' }, { model: 'rcs' }, { model: 'auto' }, { model: 'fp', tau2: 'reml' }]) {
  test(`c. dose unit (${s.model}${s.tau2 ? ', random effects' : ''}): doses x 1000, x 0.001, x 1e6 and x 1e-6 give the same Q, df, tau2, curve types and predictions at the same physical dose`, async () => {
    const base = (await run(RICH, s)).sig;
    for (const k of [1000, 1e-3, 1e6, 1e-6]) same(base, (await run(RICH, s, k)).sig, 1e-6, `dose x${k}`);
  });
}

// ---- class d: reference ----
test('d. the reference is never taken from row position: it is "None" until chosen, and choosing one gives differences from that treatment', async () => {
  const none = await run(RICH, { model: 'fp' });
  assert.equal(none.st.reference, '', 'default reference is None');
  const first = Object.fromEntries(none.st.lastStats.map(x => [x.treatment, x.target]));
  const moved = await run(RICH.slice().reverse(), { model: 'fp' });
  moved.st.lastStats.forEach(x => close(x.target, first[x.treatment], 1e-9, `no reference, rows reversed: ${x.treatment}`));
  const ref = await run(RICH, { model: 'fp', ref: 'D' });
  const t = Object.fromEntries(ref.st.lastStats.map(x => [x.treatment, x.target]));
  close(t.D, 0, 1e-12, 'reference against itself');
  close(t.A, first.A - first.D, 1e-9, 'A against D at the target dose');
});

// ---- class e: arms of one study that share its placebo arm ----
test('e. multi-arm studies: the fit equals generalised least squares on the differences from placebo with the shared-arm covariance (by hand)', async () => {
  const r = await run(RICH, { model: 'log_linear' });
  const shift = { A: r.st.fits.A.shift, D: r.st.fits.D.shift };
  assert.deepEqual(shift, { A: 2.5, D: 2.5 });
  // by hand: per study y = effect - placebo effect, variance se^2 + se0^2, covariance se0^2; columns log((dose + shift) / shift) for A and D (0 at dose 0, so the fit does not depend on the dose unit)
  const N = [[0, 0], [0, 0]], rhs = [0, 0]; let parts = [];
  for (const s of [...new Set(RICH.map(x => x[0]))]) {
    const pl = RICH.find(x => x[0] === s && x[1] === 'Placebo'), arms = RICH.filter(x => x[0] === s && x[1] !== 'Placebo');
    const y = arms.map(a => a[3] - pl[3]), X = arms.map(a => [a[1] === 'A' ? Math.log((a[2] + 2.5) / 2.5) : 0, a[1] === 'D' ? Math.log((a[2] + 2.5) / 2.5) : 0]);
    const S = arms.map((a, i) => arms.map((b, j) => pl[4] ** 2 + (i === j ? a[4] ** 2 : 0)));
    const W = arms.map((_, j) => solve(S, arms.map((__, i) => +(i === j)))); // columns of the inverse (symmetric)
    for (let i = 0; i < arms.length; i++) for (let j = 0; j < arms.length; j++) for (let a = 0; a < 2; a++) { rhs[a] += X[i][a] * W[i][j] * y[j]; for (let b = 0; b < 2; b++) N[a][b] += X[i][a] * W[i][j] * X[j][b]; }
    parts.push({ y, X, W });
  }
  const beta = solve(N, rhs);
  const q = parts.reduce((t, { y, X, W }) => { const e = y.map((v, i) => v - X[i][0] * beta[0] - X[i][1] * beta[1]); return t + e.reduce((a, _, i) => a + e.reduce((b, __, j) => b + e[i] * W[i][j] * e[j], 0), 0); }, 0);
  close(r.st.fits.A.slope, beta[0], 1e-9, 'slope of A');
  close(r.st.fits.D.slope, beta[1], 1e-9, 'slope of D');
  close(r.st.globalQ, q, 1e-9, 'Q');
  assert.equal(r.st.residualDf, 7, 'df = 9 differences - 2 slopes = 14 arms - 5 study offsets - 2 slopes');
  close(beta[0], 0.3004399860, 1e-9, 'by-hand slope of A (recorded)');
  close(beta[1], 0.1929038566, 1e-9, 'by-hand slope of D (recorded)');
  close(q, 15.4309065431, 1e-9, 'by-hand Q (recorded)');
});

// ---- class h: heterogeneity df ----
test('h. residual df counts the study offsets; with no residual df there is no Q p-value (never p = 0) and no I2', async () => {
  const one = await run(HEAD + 'S1,Placebo,0,0,0.1\nS1,A,10,0.5,0.1\nS2,Placebo,0,0,0.1\nS2,A,20,0.8,0.1', { model: 'log_linear' });
  assert.equal(one.st.residualDf, 1, '4 arms - 2 offsets - 1 slope');
  // free baseline adds a level for A: 4 arms - 2 offsets - 1 level - 1 slope = 0
  const sat = await run(HEAD + 'S1,Placebo,0,0,0.1\nS1,A,10,0.5,0.1\nS2,Placebo,0,0,0.1\nS2,A,20,0.8,0.1', { model: 'log_linear', fb: true });
  assert.equal(sat.st.residualDf, 0);
  assert.ok(sat.st.globalQ < 1e-20, 'a saturated fit leaves Q = 0');
  assert.ok(Number.isNaN(sat.st.globalI2), 'I2 not computed at 0 df');
  // the vm page has no diagnostics panel, so the displayed p-value is pinned on the source text: the two guards that keep
  // a 0-df Q from being given a p-value
  const src = readFileSync(PAGE + 'app.js', 'utf8');
  assert.match(src, /function chiSquarePValue\(q, df\) \{\s*if \(!Number\.isFinite\(q\) \|\| !Number\.isFinite\(df\) \|\| df <= 0\) return NaN;/);
  assert.match(src, /if \(!valid\.length \|\| !\(totalDf > 0\)\) return \{ valid, computed: false, Q: NaN, df: NaN, Qp: NaN, I2: NaN \};/);
});

// ---- class i: missing values ----
test('i. a missing dose, effect or SE is refused with the row named and no result is left; a negative dose and SE 0 too', async () => {
  const ok = 'S2,P,0,0,0.1\nS2,A,20,0.8,0.1';
  const cases = { 'empty SE, non-zero effect': ['S1,P,0,0,0.1\nS1,A,10,0.5,\n' + ok, /row 3: positive finite SE/], 'empty dose': ['S1,P,0,0,0.1\nS1,A,,0.5,0.1\n' + ok, /row 3/],
    'empty effect': ['S1,P,0,0,0.1\nS1,A,10,,0.1\n' + ok, /row 3/], 'SE "NA"': ['S1,P,0,0,0.1\nS1,A,10,0.5,NA\n' + ok, /row 3/], 'SE 0': ['S1,P,0,0,0\nS1,A,10,0.5,0.1\n' + ok, /row 2: positive finite SE/],
    'negative dose': ['S1,P,0,0,0.1\nS1,A,-10,0.5,0.1\n' + ok, /row 3/] };
  for (const [name, [body, re]] of Object.entries(cases)) {
    const r = await run(HEAD + body);
    assert.equal(r.st.rawData.length, 0, `${name}: no rows kept`);
    assert.equal(Object.keys(r.st.fits).length, 0, `${name}: no fit`);
    assert.ok(r.st.validation.warnings.some(w => re.test(w)), `${name}: ${r.st.validation.warnings.join(' | ')}`);
  }
  const noSe = await run('study,treatment,dose,effect\nS1,P,0,0\nS1,A,10,0.5');
  assert.equal(noSe.st.rawData.length, 0, 'no SE column: refused');
});
