// shared/analyse-my-data.js (toEffects + analyse) against R metafor.
// Reference: analyse-my-data-r-validation.R -> analyse-my-data-r-validation.json (metafor rma/escalc/predict, REML),
// for the five pairwise input types: binary (OR/RR/RD, with and without zero cells), continuous (SMD/MD),
// effect + SE, effect + CI (ratio on the log scale, and linear), and correlation (Fisher z).
// Tolerance: 1e-6 absolute on estimates, SEs, interval limits, tau2, Q (I2 in percent: 1e-4).
// The routed types (network, dta, dose-response, proportion) have no pairwise R reference here; they only get a routing test
// (see analyse-my-data.test.mjs). Proportion input is routed to the proportion page by recommend().
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const A = require(path.join(here, '../../../../shared/analyse-my-data.js'));
const EX = require(path.join(here, '../../../../analyse-my-data/examples.js'));
const ref = JSON.parse(readFileSync(path.join(here, 'analyse-my-data-r-validation.json'), 'utf8'));
const TOL = 1e-6, TOL_I2 = 1e-4;
// FINDING (not tuned away): for SMD the page uses Hedges' correction J = 1 - 3/(4*df - 1), whereas metafor's escalc uses the exact
// gamma-function factor. They differ by about 3e-6 in g on these data. The SMD case is therefore checked at 1e-5 (the same
// tolerance the page's own in-browser R check uses), and a separate test below shows the exact factor reproduces R to 1e-9.
const tolFor = c => (c.measure === 'SMD' ? 1e-5 : TOL);

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: page ${a} vs R ${b} (|diff| ${Math.abs(a - b)})`);
const build = c => {
  const t = A.parseTable(ref.csv[c.data]), d = A.detect(t);
  assert.equal(d.type, c.type, c.data + ' detected as ' + d.type);
  const opts = (c.type === 'binary' || c.type === 'continuous') ? { measure: c.measure } : {};
  return { t, d, fx: A.toEffects(t, d, opts) };
};

test('input text given to R equals the page examples (no drift between R data and page data)', () => {
  assert.equal(ref.csv.bcg, EX['binary-bcg'].text);
  assert.equal(ref.csv.cont, EX.continuous.text);
  assert.equal(ref.csv.effse, EX['effect-se'].text);
  assert.equal(ref.csv.effci, EX['effect-ci-hr'].text);
  assert.equal(ref.csv.corr, EX.correlation.text);
});

test('reference was produced by R metafor (provenance recorded)', () => {
  assert.match(ref.meta.R, /^R version/); assert.ok(ref.meta.metafor); assert.equal(Object.keys(ref.cases).length, 12);
});

for (const [name, c] of Object.entries(ref.cases)) {
  test(`toEffects reproduces escalc / hand-computed yi, vi: ${name}`, () => {
    const { fx } = build(c);
    assert.equal(fx.studies.length, c.k); assert.equal(fx.dropped.length, 0);
    fx.studies.forEach((s, i) => { near(s.yi, c.yi[i], tolFor(c), 'yi[' + i + ']'); near(s.vi, c.vi[i], tolFor(c), 'vi[' + i + ']'); });
  });
  test(`analyse (REML + Hartung-Knapp, t(k-1) PI) equals metafor test="knha": ${name}`, () => {
    const an = A.analyse(build(c).fx, {}), r = c.knha;
    near(an.mu, r.mu, tolFor(c), 'mu'); near(an.se, r.se, tolFor(c), 'se'); near(an.lo, r.lo, tolFor(c), 'ci lo'); near(an.hi, r.hi, tolFor(c), 'ci hi');
    near(an.tau2, r.tau2, tolFor(c), 'tau2'); near(an.I2, r.I2, c.measure === 'SMD' ? 1e-3 : TOL_I2, 'I2'); near(an.Q, r.QE, tolFor(c), 'Q');
    assert.ok(an.pi, 'PI present'); near(an.pi.lo, r.pi_lo, tolFor(c), 'PI lo'); near(an.pi.hi, r.pi_hi, tolFor(c), 'PI hi');
  });
  test(`analyse with knha:false equals metafor test="z" (PI by hand, t(k-1)): ${name}`, () => {
    const an = A.analyse(build(c).fx, { knha: false }), r = c.wald;
    near(an.mu, r.mu, tolFor(c), 'mu'); near(an.se, r.se, tolFor(c), 'se'); near(an.lo, r.lo, tolFor(c), 'ci lo'); near(an.hi, r.hi, tolFor(c), 'ci hi');
    near(an.tau2, r.tau2, tolFor(c), 'tau2'); near(an.I2, r.I2, c.measure === 'SMD' ? 1e-3 : TOL_I2, 'I2');
    near(an.pi.lo, r.pi_lo, tolFor(c), 'PI lo'); near(an.pi.hi, r.pi_hi, tolFor(c), 'PI hi');
  });
}

test('back-transformed display values: ratios exp(), correlations tanh()', () => {
  const o = ref.cases.binary_bcg_RR, an = A.analyse(build(o).fx, {});
  near(an.shown.est, Math.exp(o.knha.mu), 1e-9, 'RR'); near(an.shown.lo, Math.exp(o.knha.lo), 1e-9, 'RR lo');
  const r = ref.cases.correlation_ZCOR, ac = A.analyse(build(r).fx, {}); near(ac.shown.est, Math.tanh(r.knha.mu), 1e-9, 'r');
});

test('routed types get a routing test only (no pairwise R reference): network, dta, dose-response, proportion', () => {
  const page = k => { const t = A.parseTable(EX[k].text), d = A.detect(t); const fx = (d.type && !['dta', 'network', 'dose-response'].includes(d.type)) ? A.toEffects(t, d, {}) : null; return { d: d.type, p: A.recommend(d, fx, null, []).primary.page }; };
  assert.deepEqual(page('network'), { d: 'network', p: 'nma' }); assert.deepEqual(page('dta'), { d: 'dta', p: 'hsroc' });
  assert.deepEqual(page('dose-response'), { d: 'dose-response', p: 'dose-response-ma' }); assert.deepEqual(page('proportion'), { d: 'proportion', p: 'proportion-ma' });
});

test('SMD gap to R is exactly the J approximation: with metafor\'s exact gamma factor the page formula equals R to 1e-9', () => {
  const c = ref.cases.continuous_SMD, t = A.parseTable(ref.csv.cont), d = A.detect(t), m = d.mapping, num = (r, k) => Number(r[m[k]]);
  const lg = x => { // Lanczos log-gamma
    const g = 7, co = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    x -= 1; let a = co[0]; const tt = x + g + 0.5; for (let i = 1; i < g + 2; i++) a += co[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(tt) - tt + Math.log(a); };
  t.rows.forEach((r, i) => {
    const n1 = num(r, 'n1'), n0 = num(r, 'n0'), s1 = num(r, 'sd1'), s0 = num(r, 'sd0'), df = n1 + n0 - 2;
    const sp = Math.sqrt(((n1 - 1) * s1 * s1 + (n0 - 1) * s0 * s0) / df), J = Math.exp(lg(df / 2) - Math.log(Math.sqrt(df / 2)) - lg((df - 1) / 2));
    const g = J * (num(r, 'm1') - num(r, 'm0')) / sp; near(g, c.yi[i], 1e-9, 'exact-J g[' + i + ']');
    near(1 / n1 + 1 / n0 + g * g / (2 * (n1 + n0)), c.vi[i], 1e-9, 'vi[' + i + ']');
  });
});
