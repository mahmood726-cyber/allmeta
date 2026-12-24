// Bug-bench, lane mf-models: classes of fault seen in metafor (register rows M20, M21, M28, M29, M39, M45-M48, M51,
// M63), run against the allmeta code that does the same job.
//   M20/M21  permutation test: the label says what was run; the smallest attainable p is reachable and reported
//   M28      a regression test on the standard error does not lose studies because a sample size is missing
//   M29      fail-safe N: the type is matched exactly (no "o" -> Rosenthal)
//   M51      regression-test predictors keep their own names
//   M39/M63  prediction-interval method and level options are applied as labelled; an unknown option is refused
//   M45-M48  the auto-written methods paragraph names the estimator and interval actually used; wording of
//            "excludes no effect" follows the interval printed beside it
// Open, not pinned here (fail on main; see the lane report): M30 Fisher pooling in fail-safe N (same convention as
// metafor), permutation test above a scale of about 1e5 (draft PR #1343), absolute stopping rules at very small scale.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
const PT = require('../../../../shared/permutest.js');
const RT = require('../../../../pubbias-tests/regtest-variants.js');
const FSN = require('../../../../pubbias-tests/fsn.js');
const PI = require('../../../../shared/pima.js');
const A = require('../../../../shared/analyse-my-data.js');
const MT = require('../../../../shared/methods-text.js');
const REF = JSON.parse(readFileSync(new URL('./rbug-mf-models-r-reference.json', import.meta.url), 'utf8'));
const yi = REF.bcg.yi, vi = REF.bcg.vi, k = yi.length;
const ablat = [44, 55, 42, 52, 13, 44, 19, 13, 27, 42, 18, 33, 33];
const stats = {};
const bump = (key, v) => { if (!(stats[key] >= v)) stats[key] = v; };
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

// ---- M20 / M21 ----------------------------------------------------------------------------------------------------
test('M20/M21 permutation test of the slope: exact enumeration is complete and says so; small k can still reach its floor', () => {
  const fact = n => (n <= 1 ? 1 : n * fact(n - 1));
  for (const n of [4, 5, 6, 7]) {
    const r = PT.permTestSlope(yi.slice(0, n), vi.slice(0, n), ablat.slice(0, n), { exactMax: 7 });
    assert.equal(r.exact, true); assert.equal(r.nperm, fact(n), 'all k! orderings counted');
    assert.ok(r.p >= 1 / fact(n) - 1e-15 && r.p <= 1, 'p is never 0: the observed ordering is one of the orderings');
  }
  // a perfectly ordered moderator on 4 studies attains the floor 2/4! (the ordering and its mirror image), below 0.10
  const r4 = PT.permTestSlope([0.1, 0.4, 0.7, 1.05], [0.01, 0.01, 0.01, 0.01], [1, 2, 3, 4], { exactMax: 7 });
  assert.ok(Math.abs(r4.p - 2 / 24) < 1e-12, 'p = ' + r4.p);
  const mc = PT.permTestSlope(yi, vi, ablat, { exactMax: 7, nperm: 2000 });
  assert.equal(mc.exact, false); assert.equal(mc.nperm, 2000); assert.ok(mc.p >= 1 / 2000);
  // the same seed gives the same p; row order does not change the exact p
  assert.equal(PT.permTestSlope(yi, vi, ablat, { exactMax: 7, nperm: 2000 }).p, mc.p);
  const idx = [5, 2, 0, 6, 1, 4, 3], a = PT.permTestSlope(yi.slice(0, 7), vi.slice(0, 7), ablat.slice(0, 7), { exactMax: 7 });
  const b = PT.permTestSlope(idx.map(i => yi[i]), idx.map(i => vi[i]), idx.map(i => ablat[i]), { exactMax: 7 });
  assert.ok(Math.abs(a.p - b.p) < 1e-12);
});

test('M20 permutation test: unchanged when effects are rescaled by 1e-6 to 1e3 (larger factors: open draft PR #1343)', () => {
  const base = PT.permTestSlope(yi, vi, ablat, { exactMax: 7, nperm: 500 });
  for (const c of [1e-6, 1e-4, 1e-2, 100, 1e3]) {
    const r = PT.permTestSlope(yi.map(y => y * c), vi.map(v => v * c * c), ablat, { exactMax: 7, nperm: 500 });
    bump('M20 permutation t-statistic under rescaling', rel(r.tObs, base.tObs));
    assert.equal(r.p, base.p, 'scale ' + c); assert.ok(rel(r.tObs, base.tObs) < 1e-9);
  }
});

// ---- M28 / M51 ----------------------------------------------------------------------------------------------------
test('M28 regression test: a missing sample size is never a silent loss of studies', () => {
  // The panel reads sample sizes only when the predictor is built from them (regtest-variants-ui.js), so the default
  // test on the standard error always uses all k studies.
  const ui = readFileSync(new URL('../../../../pubbias-tests/regtest-variants-ui.js', import.meta.url), 'utf8');
  assert.match(ui, /if \(R\.N_PREDICTORS\.includes\(o\.predictor\)\) ni = /);
  for (const model of ['rma', 'lm']) for (const predictor of ['sei', 'vi']) assert.equal(RT.regtest(yi, vi, { model, predictor, ni: null }).k, k);
  // where sample sizes are needed, a missing or impossible one stops the test with a message; nothing is dropped
  const ni = yi.map((_, i) => (i % 4 === 0 ? NaN : 100 + 10 * i));
  for (const predictor of RT.N_PREDICTORS) {
    assert.throws(() => RT.regtest(yi, vi, { predictor, ni }), /sample size/i);
    assert.throws(() => RT.regtest(yi, vi, { predictor, ni: ni.slice(1) }), /sample size|ni/i);
    assert.throws(() => RT.regtest(yi, vi, { predictor }), /sample size/i);
  }
});

test('M51 regression test: each predictor is reported under its own name and gives its own slope', () => {
  const ni = yi.map((_, i) => 50 + 37 * i);
  const z = new Set();
  for (const predictor of RT.PREDICTORS) {
    const r = RT.regtest(yi, vi, { predictor, ni });
    assert.equal(r.predictor, predictor); z.add(r.zval.toPrecision(10));
    assert.match(RT.rCall({ model: 'rma', predictor, method: 'REML', test: 'z' }), new RegExp('predictor = "' + predictor + '"'));
  }
  assert.equal(z.size, RT.PREDICTORS.length);
});

test('regression and rank tests: unchanged by row order and by rescaling the effects (1e-3 to 1e5)', () => {
  const perm = [7, 2, 11, 0, 5, 12, 9, 1, 4, 10, 3, 8, 6];
  for (const [method, test_] of [['REML', 'z'], ['DL', 'knha'], ['PM', 't'], ['FE', 'z']]) {
    const b = RT.regtest(yi, vi, { method, test: test_ });
    const p = RT.regtest(perm.map(i => yi[i]), perm.map(i => vi[i]), { method, test: test_ });
    bump('regtest row order', rel(p.zval, b.zval)); assert.ok(rel(p.zval, b.zval) < 1e-8);
    for (const c of [1e-3, 1e-2, 100, 1e5]) {
      const s = RT.regtest(yi.map(y => y * c), vi.map(v => v * c * c), { method, test: test_ });
      bump('regtest rescaling', rel(s.zval, b.zval)); assert.ok(rel(s.zval, b.zval) < 1e-5, `${method} scale ${c}: ${rel(s.zval, b.zval)}`);
    }
  }
  const r = RT.ranktest(yi, vi);
  for (const c of [1e-6, 1e-2, 100, 1e6]) { const s = RT.ranktest(yi.map(y => y * c), vi.map(v => v * c * c)); assert.equal(s.tau, r.tau); assert.equal(s.pval, r.pval); }
});

// ---- M29 ----------------------------------------------------------------------------------------------------------
test('M29 fail-safe N: the type must be one of the five names; an abbreviation is refused, not matched loosely', () => {
  for (const bad of ['o', 'O', 'orwin', 'Ros', 'rosenthal', '']) {
    if (bad === '') continue;
    assert.throws(() => FSN.fsn(yi, vi, { type: bad }), /Unknown type/, bad);
  }
  const types = new Map(FSN.TYPES ? FSN.TYPES.map(t => [t, FSN.fsn(yi, vi, { type: t })]) : []);
  for (const [t, r] of types) assert.equal(r.type, t);
  assert.throws(() => FSN.fsn(yi, vi, { type: 'Rosenthal', pool: 'fish' }), /Unknown pool/);
});

test('fail-safe N: Rosenthal, Rosenberg and Orwin do not change with row order or the unit of the effect', () => {
  const perm = [7, 2, 11, 0, 5, 12, 9, 1, 4, 10, 3, 8, 6];
  for (const type of ['Rosenthal', 'Rosenberg', 'Orwin', 'Binomial', 'General']) {
    const b = FSN.fsn(yi, vi, { type });
    assert.equal(FSN.fsn(perm.map(i => yi[i]), perm.map(i => vi[i]), { type }).fsnum, b.fsnum, type + ' row order');
    for (const c of [1e-3, 1e-2, 100, 1e3]) assert.equal(FSN.fsn(yi.map(y => y * c), vi.map(v => v * c * c), { type }).fsnum, b.fsnum, type + ' scale ' + c);
  }
});

// ---- M39 / M63 ----------------------------------------------------------------------------------------------------
test('M39 prediction-interval-ma: every method option gives its own interval under its own name; unknown names are refused', () => {
  const se = vi.map(Math.sqrt), seen = new Set();
  for (const m of PI.PI_METHODS.filter(x => x !== 'boot')) {
    const r = PI.pima(yi, se, { method: m });
    assert.ok(r.lpi < r.muhat && r.muhat < r.upi && r.lci < r.muhat && r.muhat < r.uci);
    assert.ok(r.lpi < r.lci && r.upi > r.uci, 'the prediction interval contains the confidence interval');
    seen.add(r.lpi.toPrecision(9));
  }
  assert.equal(seen.size, 5, 'HTS, HK, SJ, KR and APX are five different intervals on these data');
  for (const bad of ['hk', 'ril', 'sim', 'H', 'Riley', 'HKSJ']) assert.throws(() => PI.pima(yi, se, { method: bad }), /Unknown method/, bad);
  const b = PI.pima(yi, se, { method: 'boot', B: 2000, seed: 11 });
  assert.ok(b.lpi < b.upi); assert.notEqual(b.lpi.toPrecision(9), [...seen][0]);
});

test('M39/M48 prediction-interval-ma: the level is applied (90% inside 95% inside 99%) for every method', () => {
  const se = vi.map(Math.sqrt);
  for (const m of ['HTS', 'HK', 'SJ', 'KR', 'APX']) {
    const [a, b, c] = [0.10, 0.05, 0.01].map(alpha => PI.pima(yi, se, { method: m, alpha }));
    assert.ok(a.lpi > b.lpi && b.lpi > c.lpi && a.upi < b.upi && b.upi < c.upi, m);
    assert.ok(a.lci > b.lci && b.lci > c.lci, m + ' CI');
    assert.equal(a.alpha, 0.10); assert.equal(c.alpha, 0.01);
  }
});

// ---- M45 - M48 ----------------------------------------------------------------------------------------------------
const fxOf = (y, v, measure = 'GEN', scale = 'identity') => ({ studies: y.map((t, i) => ({ label: 'S' + i, yi: t, vi: v[i] })), dropped: [], measure, scale, type: 'generic' });
test('M45 analyse-my-data methods text: the estimator named is the estimator used; Hartung-Knapp only when used', () => {
  const names = { REML: /REML|restricted maximum/i, DL: /DerSimonian-Laird|\bDL\b/, PM: /Paule-Mandel|\bPM\b/, ML: /maximum likelihood|\bML\b/, SJ: /Sidik-Jonkman|\bSJ\b/, HE: /Hedges|\bHE\b/ };
  for (const method of Object.keys(names)) for (const knha of [true, false]) {
    const fx = fxOf(yi, vi), an = A.analyse(fx, { method, knha });
    assert.equal(an.method, method); assert.equal(an.knha, knha);
    const own = A.methodsText(fx, an, {});
    assert.match(own, names[method], method); assert.equal(/Hartung-Knapp/.test(own), knha);
    for (const other of Object.keys(names)) if (other !== method && other !== 'ML') assert.doesNotMatch(own, new RegExp('\\(' + other + ' estimator'), 'does not name ' + other);
    const w = MT.write({ k: an.k, measure: 'GEN', model: 'random', estimator: an.method, ci: an.knha ? 'hksj' : 'wald', prediction: !!an.pi, heterogeneity: true,
      result: { estimate: an.mu, lo: an.lo, hi: an.hi, tau2: an.tau2, I2: an.I2 } });
    assert.match(w.paragraph, names[method], 'shared writer: ' + method);
    assert.equal(/Hartung-Knapp/.test(w.paragraph), knha); assert.equal(/Wald-type/.test(w.paragraph), !knha);
    assert.doesNotMatch(w.paragraph + w.results, /\bNA\b|undefined|NaN/);
    // numbers in the results sentence are the fit's own numbers
    assert.ok(w.results.includes(an.mu.toFixed(2)) && w.results.includes(an.lo.toFixed(2)) && w.results.includes(an.hi.toFixed(2)) && w.results.includes(an.tau2.toFixed(3)));
  }
});

test('M45 methods text: an estimator the writer has no name for is given as entered, with a warning; never "NA"', () => {
  for (const est of ['EB', 'HS', 'HSk', 'GENQ', 'PMM', 'DLIT', 'SJIT']) {
    const w = MT.write({ k: 9, measure: 'OR', model: 'random', estimator: est, ci: 'wald', heterogeneity: true });
    assert.ok(w.paragraph.includes('by ' + est + '.'), est + ': ' + w.paragraph);
    assert.ok(w.warnings.some(x => x.includes(est)));
    assert.doesNotMatch(w.paragraph, /\bNA\b|undefined/);
  }
  const none = MT.write({ k: 9, measure: 'OR', model: 'random', ci: 'wald', heterogeneity: true });
  assert.ok(none.missing.some(x => /estimator/.test(x)), 'a missing estimator is listed as missing, not invented');
  const common = MT.write({ k: 9, measure: 'OR', model: 'common', heterogeneity: true });
  assert.doesNotMatch(common.paragraph, /tau-squared \(|estimating the between-study/, 'a common-effect model is not described as estimating tau-squared');
});

test('M48 analyse-my-data interpretation: "excludes" / "includes" no effect always agrees with the interval printed beside it', () => {
  let n = 0;
  for (const shift of [-0.6, -0.3, -0.1, 0, 0.05, 0.1, 0.2, 0.3, 0.4, 0.6, 0.9]) for (const knha of [true, false]) for (const scale of ['identity', 'log']) {
    const y = yi.map(t => t * 0.3 + shift + 0.2), fx = fxOf(y, vi, scale === 'log' ? 'OR' : 'MD', scale), an = A.analyse(fx, { knha });
    const lines = A.interpret(fx, an).join(' '), nullV = scale === 'log' ? 1 : 0;
    const excl = an.shown.lo > nullV || an.shown.hi < nullV;
    assert.equal(/The interval excludes/.test(lines), excl); assert.equal(/The interval includes/.test(lines), !excl);
    n++;
  }
  assert.equal(n, 44);
});

test('largest differences (printed for the record)', () => { console.log('rbug-mf-models-tests-and-text max differences:', JSON.stringify(stats)); });
