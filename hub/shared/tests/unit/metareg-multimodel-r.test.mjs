// meta-regression "Multimodel inference" panel: the engine (meta-regression/multimodel.js) against R.
// Reference: meta-regression/validate/multimodel-reference.json, written by multimodel-reference.R:
//   metafor 4.8-0 rma() for every subset, MuMIn 1.48.19 dredge / model.sel / model.avg / sw (CRAN source),
//   glmulti 1.0.9 coef.glmulti (function from the CRAN source on a hand-built object), and an exact optimum of
//   every fit (Newton on the analytic score) with weights and averages by the published formulas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), app = join(here, '..', '..', '..', '..', 'meta-regression');
const M = createRequire(import.meta.url)(join(app, 'multimodel.js'));
const ref = JSON.parse(readFileSync(join(app, 'validate', 'multimodel-reference.json'), 'utf8'));
const CRITS = ['AICc', 'AIC', 'BIC'], VARS = ['revised', 'buckland'];
const scaleOf = (y) => Math.sqrt(y.reduce((a, b) => a + b * b, 0) / y.length);
const near = (a, b, tol, scale, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(Math.abs(b), scale || 0), `${msg}: page ${a}, R ${b}`);
const fits = new Map();
// AICc needs n - df - 1 > 0 for the largest model (n = k for ML, k - p for REML); the page refuses otherwise
const aiccOk = (s, method) => { const k = s.y.length, p = s[method].terms.length + 1; return (method === 'REML' ? k - p : k) - (p + 1) - 1 > 0; };
const run = (s, method, crit, variance) => { const key = [s.id, method, crit, variance].join('|');
  if (!fits.has(key)) fits.set(key, M.allSubsets({ y: s.y, v: s.v, names: s[method].terms, cols: s.M }, { method, crit, variance }));
  return fits.get(key); };

test('reference covers at least 15 data sets, 3 to 8 moderators, both estimators', () => {
  assert.ok(ref.sets.length >= 15);
  const p = ref.sets.map((s) => s.ML.terms.length); assert.ok(Math.min(...p) === 3 && Math.max(...p) === 8);
  for (const s of ref.sets) for (const m of ['ML', 'REML']) assert.equal(s[m].models.length, 2 ** s[m].terms.length);
  assert.ok(ref.sets.some((s) => s.id === 'bangertdrowns2004'));
});

test('every model: tau2, coefficients, SEs and log-likelihood equal the exact optimum found in R', () => {
  let n = 0;
  for (const s of ref.sets) for (const method of ['ML', 'REML']) {
    const res = run(s, method, 'AIC', 'revised'), by = new Map(res.models.map((m) => [m.mask.join(''), m])), sc = scaleOf(s.y);
    for (const r of s[method].models) { const m = by.get(r.mask.join('')), w = `${s.id} ${method} ${r.mask.join('')}`; n++;
      near(m.tau2, r.ex_tau2, 1e-8, sc * sc * 1e-3, w + ' tau2');
      assert.ok(Math.abs(m.ll - r.ex_ll) <= 1e-9 * Math.max(1, Math.abs(r.ex_ll)), w + ` logLik ${m.ll} vs ${r.ex_ll}`);
      assert.equal(m.df, r.df); assert.equal(m.nobs, r.nobs);
      m.b.filter((x) => x !== null).forEach((x, j) => near(x, r.ex_b[j], 1e-8, r.ex_se[j], w + ' b' + j));
      m.se.filter((x) => x !== null).forEach((x, j) => near(x, r.ex_se[j], 1e-8, 0, w + ' se' + j));
      for (const c of CRITS) if (c !== 'AICc' || r.nobs - r.df - 1 > 0) assert.ok(Math.abs(m[c] - r.ex_ic[c]) <= 2e-9 * Math.max(1, Math.abs(r.ex_ic[c])), w + ' ' + c);
    }
  }
  assert.equal(n, 1440, 'fits compared');
});

// metafor stops on an absolute change of tau2, so on effects in very small units (sim-small-units, tau2 about 5e-8)
// its tau2 is 2e-5 (relative) from the optimum even with the tight control; everywhere else it is within 3e-9.
test('every model agrees with metafor rma() run to tight convergence', () => {
  for (const s of ref.sets) for (const method of ['ML', 'REML']) {
    const tol = s.id === 'sim-small-units' ? 1e-4 : 1e-7;
    const res = run(s, method, 'AIC', 'revised'), by = new Map(res.models.map((m) => [m.mask.join(''), m])), sc = scaleOf(s.y);
    for (const r of s[method].models) { const m = by.get(r.mask.join('')), w = `${s.id} ${method} ${r.mask.join('')}`;
      near(m.tau2, r.tau2, tol, sc * sc * 1e-3, w + ' tau2');
      for (const c of CRITS) if (c !== 'AICc' || r.nobs - r.df - 1 > 0) assert.ok(Math.abs(m[c] - r.fitstats[c]) <= 1e-8 * Math.max(1, Math.abs(r.fitstats[c])), w + ` ${c} vs fitstats(): ${m[c]} vs ${r.fitstats[c]}`);
      m.b.filter((x) => x !== null).forEach((x, j) => near(x, r.b[j], tol, r.se[j], w + ' b' + j));
    }
  }
});

test('Akaike weights, sums of weights and averaged coefficients equal the published formulas on the exact fits', () => {
  for (const s of ref.sets) for (const method of ['ML', 'REML']) for (const crit of CRITS) for (const variance of VARS) {
    if (crit === 'AICc' && !aiccOk(s, method)) continue;
    const res = run(s, method, crit, variance), by = new Map(res.models.map((m) => [m.mask.join(''), m])), E = s[method].crit[crit].exact, w = `${s.id} ${method} ${crit} ${variance}`;
    s[method].models.forEach((r, i) => assert.ok(Math.abs(by.get(r.mask.join('')).weight - E.weights[i]) <= 1e-8, w + ' weight ' + i));
    res.importance.forEach((q, j) => assert.ok(Math.abs(q.importance - E.importance[j]) <= 1e-8, w + ' importance ' + q.name));
    for (const [nm, tab] of [['full', res.full], ['subset', res.subset]]) tab.forEach((q, j) => { const e = E[nm + '_' + variance];
      near(q.est, e.est[j], 1e-7, e.se[j], `${w} ${nm} est ${q.name}`); near(q.se, e.se[j], 1e-7, 0, `${w} ${nm} se ${q.name}`); });
  }
});

test('MuMIn dredge + model.avg + sw: same weights, importance, full and conditional averages (ML; REML with AIC and BIC)', () => {
  let n = 0;
  for (const s of ref.sets) for (const method of ['ML', 'REML']) for (const crit of CRITS) {
    if (method === 'REML' && crit === 'AICc') continue;        // MuMIn's AICc uses another sample size under REML: next test
    for (const variance of VARS) {
      const res = run(s, method, crit, variance), by = new Map(res.models.map((m) => [m.mask.join(''), m])), R = s[method].crit[crit].mumin, w = `${s.id} ${method} ${crit} ${variance}`;
      s[method].models.forEach((r, i) => assert.ok(Math.abs(by.get(r.mask.join('')).weight - R.weights[i]) <= 1e-6, w + ` weight ${i}: ${by.get(r.mask.join('')).weight} vs ${R.weights[i]}`));
      res.importance.forEach((q, j) => assert.ok(Math.abs(q.importance - R.importance[j]) <= 1e-6, w + ' importance ' + q.name));
      for (const [nm, tab] of [['full', res.full], ['subset', res.subset]]) tab.forEach((q, j) => { const e = R[nm + '_' + variance]; n++;
        near(q.est, e.est[j], 1e-5, e.se[j], `${w} ${nm} est ${q.name}`); near(q.se, e.se[j], 1e-5, 0, `${w} ${nm} se ${q.name}`); });
      if (variance === 'revised') res.full.forEach((q, j) => { assert.ok(Math.abs(q.lower - R.ci_full_lo[j]) <= 1e-5 * q.se, w + ' CI lower'); assert.ok(Math.abs(q.upper - R.ci_full_hi[j]) <= 1e-5 * q.se, w + ' CI upper'); });
    }
  }
  assert.ok(n >= 1000, 'averaged coefficients compared: ' + n);
});

test('REML: the page follows metafor fitstats() for AICc (n = k - p); MuMIn::AICc uses n = k, and that is the whole difference', () => {
  let differ = 0;
  for (const s of ref.sets) { const res = run(s, 'REML', 'AIC', 'revised'), by = new Map(res.models.map((m) => [m.mask.join(''), m])), k = s.y.length;
    for (const r of s.REML.models) { const m = by.get(r.mask.join('')), mumin = -2 * m.ll + 2 * m.df * k / (k - m.df - 1);
      assert.ok(Math.abs(mumin - r.mumin.AICc) <= 1e-8 * Math.max(1, Math.abs(mumin)), `${s.id}: MuMIn AICc ${r.mumin.AICc}, formula with n = k ${mumin}`);
      if (Math.abs(r.mumin.AICc - r.fitstats.AICc) > 1e-6) differ++; } }
  assert.equal(differ, 720, 'models where MuMIn and metafor disagree on the REML AICc');
});

test('glmulti coef(): same estimates, importance, Buckland and Johnson variances and half-widths', () => {
  for (const s of ref.sets) for (const method of ['ML', 'REML']) for (const crit of CRITS) {
    if (crit === 'AICc' && !aiccOk(s, method)) continue;
    const G = s[method].crit[crit].glmulti, w = `${s.id} ${method} ${crit}`;
    for (const variance of VARS) { const res = run(s, method, crit, variance);
      res.full.forEach((q, j) => { near(q.est, G.est[j], 1e-5, q.se, w + ' est ' + q.name); assert.equal(q.nModels, G.nb[j]);
        near(q.se * q.se, variance === 'revised' ? G.var_johnson[j] : G.var_buckland[j], 2e-5, 0, `${w} ${variance} variance ${q.name}`);
        if (variance === 'buckland') near(q.upper - q.est, G.half_width[j], 1e-5, 0, w + ' half-width ' + q.name); });
      res.importance.forEach((q, j) => assert.ok(Math.abs(q.importance - G.importance[j + 1]) <= 1e-6, w + ' importance ' + q.name)); }
  }
});

test('R fault on record: coefTable() of model.avg(revised.var = FALSE) still returns the revised standard errors', () => {
  let n = 0, same = 0;
  for (const s of ref.sets) { const R = s.ML.crit.AICc.mumin;
    R.coeftable_se_revisedvar_false.forEach((x, j) => { n++; if (Math.abs(x - R.full_revised.se[j]) <= 1e-12 * x) same++; assert.ok(R.full_buckland.se[j] <= R.full_revised.se[j] * (1 + 1e-12)); }); }
  assert.equal(same, n);
});

test('the write-up example: imag carries most weight; sums of weights as printed by sw()', () => {
  const src = readFileSync(join(app, 'multimodel-panel.js'), 'utf8');
  const ex = (0, eval)(src.match(/const EXAMPLE = (\[[\s\S]*?\]\.join\('\\n'\));/)[1]);
  const d = M.parse(ex); assert.equal(d.y.length, 41); assert.deepEqual(d.names, ['length', 'wic', 'feedback', 'info', 'pers', 'imag', 'meta']);
  const res = M.allSubsets(d); assert.equal(res.nModels, 128);
  const imp = Object.fromEntries(res.importance.map((q) => [q.name, q.importance.toFixed(2)]));
  assert.deepEqual(imp, { length: '0.33', wic: '0.26', feedback: '0.37', info: '0.24', pers: '0.29', imag: '0.85', meta: '0.42' });
  assert.deepEqual(res.models[0].terms, ['imag']);
  const s = ref.sets.find((q) => q.id === 'bangertdrowns2004');
  d.y.forEach((y, i) => { assert.equal(y, s.y[i]); assert.equal(d.v[i], s.v[i]); });
});

test('AICc with too few studies is refused, where R returns a number from a non-positive denominator', () => {
  const s = ref.sets.find((q) => q.id === 'sim-k-small'); assert.equal(aiccOk(s, 'REML'), false); assert.equal(aiccOk(s, 'ML'), true);
  assert.throws(() => run(s, 'REML', 'AICc', 'revised'), (e) => e.refusal === true && /AICc is not defined for the largest model with 9 studies/.test(e.message));
  const full = s.REML.models.find((m) => m.mask.join('') === '111'); assert.equal(full.nobs - full.df - 1, -1); assert.ok(Number.isFinite(full.fitstats.AICc) && Number.isFinite(full.mumin.AICc));
});

test('refusals name the problem', () => {
  const base = { y: [0.1, 0.3, -0.2, 0.5, 0.2, 0.0, 0.4], v: [0.02, 0.03, 0.05, 0.04, 0.02, 0.06, 0.03] };
  const bad = (cols, names, re, o) => assert.throws(() => M.allSubsets(Object.assign({}, base, { cols, names }), o), (e) => e.refusal === true && re.test(e.message));
  bad([[1, 1, 1, 1, 1, 1, 1]], ['a'], /same value in every study/);
  bad([[1, 2, 3, 4, 5, 6, 8], [2, 4, 6, 8, 10, 12, 16]], ['a', 'b'], /"b" is a linear combination/);
  bad([[1, 2, 3, 4, 5, 6, 8], [1, 0, 1, 0, 1, 1, 0], [0, 0, 1, 1, 0, 1, 0], [5, 3, 1, 2, 2, 8, 1], [1, 4, 2, 2, 7, 1, 0]], ['a', 'b', 'c', 'd', 'e'], /at least 8 studies are needed, 7 were given/);
  bad([[1, 2, 3, 4, 5, 6, 8], [1, 0, 1, 0, 1, 1, 0], [0, 0, 1, 1, 0, 1, 0]], ['a', 'b', 'c'], /AICc is not defined/, { method: 'REML' });
  bad([[1, 2, 3, 4, 5, 6, 8]], ['a'], /Criterion must be/, { crit: 'DIC' });
  bad(Array.from({ length: 11 }, (_, j) => [1, 2, 3, 4, 5, 6, 8].map((x) => x * (j + 1) % 7)), 'abcdefghijk'.split(''), /At most 10 moderators/);
  assert.throws(() => M.parse('yi,vi,x\n0.1,0.02,1\n0.2,abc,2'), /Line 3: sampling variance "abc" is not a number/);
  assert.throws(() => M.parse('yi,vi,x\n0.1,0.02\n'), /Line 2 has 2 values; the header line has 3 columns/);
  assert.throws(() => M.parse('y,v,x\n0.1,0.02,1\n0.2,0.03,2'), /needs a column named yi/);
  assert.throws(() => M.parse('yi,vi,x\n0.1,-0.02,1\n0.2,0.03,2'), /Line 2: the sampling variance must be positive/);
  assert.throws(() => M.parse('yi,vi,my mod\n0.1,0.02,1\n0.2,0.03,2'), /Moderator name "my mod"/);
});

test('parser: standard errors, study labels, semicolons with decimal commas', () => {
  const d = M.parse('study;yi;sei;dose\n# comment\nA;0,5;0,2;1,5\nB;-0,1;0,1;3\n');
  assert.deepEqual(d.y, [0.5, -0.1]); assert.ok(Math.abs(d.v[0] - 0.04) < 1e-15 && Math.abs(d.v[1] - 0.01) < 1e-15); assert.deepEqual(d.cols, [[1.5, 3]]); assert.deepEqual(d.labels, ['A', 'B']);
});

test('R code and CSV carry the settings and every model', () => {
  const s = ref.sets.find((q) => q.id === 'bcg'), data = { y: s.y, v: s.v, names: s.ML.terms, cols: s.M };
  const res = M.allSubsets(data, { method: 'ML', crit: 'BIC', variance: 'buckland', level: 0.9 }), code = M.rCode(data, res.options), csv = M.toCSV(res);
  assert.match(code, /eval\(metafor:::\.MuMIn\)/); assert.match(code, /mods = ~ ablat \+ year \+ random \+ systematic, data = dat, method = "ML"/);
  assert.match(code, /dredge\(full, rank = "BIC"/); assert.match(code, /model\.avg\(res, revised\.var = FALSE\)/); assert.match(code, /qnorm\(1 - \(1 - 0\.9\) \/ 2\)/); assert.doesNotMatch(code, /confint\(avg/);
  assert.equal(csv.split('\n').filter((l) => /^\d+,/.test(l)).length, 16); assert.match(csv, /criterion BIC; variance buckland; level 0\.9; studies 13/);
  assert.match(M.rCode(data, { method: 'REML' }), /REML: restricted likelihoods/);
});

test('parser refuses repeated column names and both se and sei', () => {
  assert.throws(() => M.parse('yi,vi,yi\n0.1,0.02,1\n0.2,0.03,2\n0.3,0.02,3'), /"yi" appears more than once/);
  assert.throws(() => M.parse('yi,vi,x,X\n0.1,0.02,1,2\n0.2,0.03,2,3\n0.3,0.02,3,1'), /"X" appears more than once/);
  assert.throws(() => M.parse('yi,se,sei\n0.1,0.1,0.1\n0.2,0.2,0.2\n0.3,0.1,0.1'), /either/i);
  assert.throws(() => M.parse('yi,sei,sei,x\n0.1,0.1,0.1,1\n0.2,0.2,0.2,2\n0.3,0.1,0.1,3'), /more than once/);
});

test('Buckland R code builds the interval from the Buckland standard errors (MuMIn confint() uses the revised formula)', () => {
  const data = { y: [0.1, 0.2, 0.4], v: [0.01, 0.02, 0.03], names: ['x'], cols: [[1, 2, 3]] };
  const bu = M.rCode(data, { variance: 'buckland' }), re = M.rCode(data, { variance: 'revised' });
  assert.match(bu, /coefmat\.full/); assert.match(bu, /qnorm\(1 - \(1 - 0\.95\) \/ 2\)/); assert.doesNotMatch(bu, /confint\(avg/);
  assert.match(re, /confint\(avg, full = TRUE\)/);
});

test('normal quantile and tail used for the intervals and p-values', () => {
  assert.ok(Math.abs(M.qnorm(0.975) - 1.959963984540054) < 1e-14); assert.ok(Math.abs(M.qnorm(0.95) - 1.6448536269514722) < 1e-14);
  assert.ok(Math.abs(M.pnorm(-1.959963984540054) - 0.025) < 1e-15); assert.ok(Math.abs(M.pnorm(-6) / 9.865876450376946e-10 - 1) < 1e-12);
});
