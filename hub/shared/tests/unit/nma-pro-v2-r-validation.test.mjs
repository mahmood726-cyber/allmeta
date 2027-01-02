// nma-pro-v2: the whole network result against netmeta, on several networks and estimators.
// Stored run: nma-pro-v2/tests/nma-pro-v2-netmeta-validation.json, written by nma-pro-v2-netmeta-validation.R
// (R 4.6.0, netmeta, meta; the versions are in the JSON). Compared here:
//   tau2, Q, df, I2 (DL, REML, ML where netmeta offers them);
//   every cell of the league table: estimate, SE, 95% CI (netmeta TE/seTE/lower/upper.random);
//   95% prediction intervals vs the reference (netmeta lower/upper.predict: t with df.Q);
//   P-scores (netrank) and SUCRA (netrank, method = "SUCRA", 20000 simulations);
//   node-splitting direct / indirect / difference (netsplit, back-calculation).
// Networks: a seeded 6-treatment network of 18 two-arm studies (inputs stored in the JSON), the two-arm Senn 2013
// network, the full Senn 2013 data with its 3-arm study (DL; netmeta's REML/ML ignore a multi-arm study's covariance on
// TE/seTE input, see nma-pro-v2/tests/nmapro3_reference.R), and smoking cessation from arm counts (OR).
// The page's own engine is loaded whole from nma-pro-v2/nma-pro-v8.0.html (same loader as nma-pro-v2/tests/nmapro4_harness.cjs).
// Where page and netmeta differ the test is registered as `todo` (runs, prints, does not fail); see the header of each.
// NMA_PAGE points the test at another copy of the page. NMA_PRINT=1 prints every compared number.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../..');
const ROOT = path.join(REPO, 'nma-pro-v2');
const REF = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'nma-pro-v2-netmeta-validation.json'), 'utf8'));
const html = fs.readFileSync(process.env.NMA_PAGE || path.join(ROOT, 'nma-pro-v8.0.html'), 'utf8');

const noop = () => {};
const el = () => ({ textContent: '', value: '', innerHTML: '', style: {}, dataset: {}, checked: false,
  classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, addEventListener: noop,
  querySelector: () => null, querySelectorAll: () => [], appendChild: noop, setAttribute: noop, getAttribute: () => null });
const s = {
  console: { log: noop, warn: noop, info: noop, error: noop, debug: noop }, Math, Number, Array, Object, JSON, Date,
  Error, TypeError, RangeError, Infinity, NaN, isNaN, isFinite, parseInt, parseFloat, Map, Set, Promise, Symbol,
  Float64Array, Uint32Array, Int32Array, BigUint64Array, BigInt, setTimeout: noop, setInterval: noop, clearTimeout: noop, clearInterval: noop,
  document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [], createElement: el, body: el(), documentElement: el(),
    addEventListener: noop, readyState: 'loading', currentScript: null },
  navigator: { userAgent: 'Node.js', clipboard: {} }, location: { hash: '', search: '', href: '' }, history: { pushState: noop, replaceState: noop },
  localStorage: { getItem: () => null, setItem: noop, removeItem: noop }, sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
  addEventListener: noop, removeEventListener: noop, dispatchEvent: noop, CustomEvent: function () {},
  matchMedia: () => ({ matches: false, addEventListener: noop }), requestAnimationFrame: noop, getComputedStyle: () => ({ getPropertyValue: () => '' }),
  Blob: function () {}, URL: { createObjectURL: () => '' }, URLSearchParams, Intl: globalThis.Intl, TextEncoder, TextDecoder, performance: { now: () => 0 } };
s.window = s; s.self = s; s.globalThis = s;
const ctx = vm.createContext(s);
const blocks = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
const main = blocks.find(m => m[1].includes('const Stats='));
assert.ok(main, 'main inline script with const Stats= not found');
for (const m of html.slice(0, main.index).matchAll(/<script src="\.\.\/shared\/([\w.-]+\.js)"[^>]*><\/script>/g)) {
  const f = path.join(REPO, 'shared', m[1]);
  vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
}
vm.runInContext(main[1] + '\n;globalThis.__X = {FrequentistNMA, TreatmentRanking};', ctx, { filename: 'nma-pro-v8.0.html' });
const X = vm.runInContext('__X', ctx);

const readCsv = f => {
  const [head, ...rows] = fs.readFileSync(path.join(ROOT, 'tests', f), 'utf8').trim().split(/\r?\n/);
  const h = head.split(',').map(x => x.replace(/"/g, ''));
  return rows.map(l => Object.fromEntries(l.split(',').map((v, i) => [h[i], v.replace(/"/g, '')])));
};
const contrasts = rows => rows.map(r => ({ name: r.study, study: r.study, treatment1: r.treat1, treatment2: r.treat2, yi: +r.yi, se: +r.sei, vi: (+r.sei) ** 2 }));
const binary = rows => rows.map(r => ({ name: r.study, study: r.study, treatment1: r.treat1, treatment2: r.treat2, events1: +r.e1, n1: +r.n1, events2: +r.e2, n2: +r.n2 }));
const simRows = REF.inputs.sim;   // jsonlite writes the data frame as one object per row: study, treat1, treat2, sei, yi
const DATA = { sim: contrasts(simRows), senn2: contrasts(readCsv('fixtures/nmapro2-senn2013-2arm.csv')),
  senn: contrasts(readCsv('fixtures/nmapro3-senn2013-full.csv')), smoking: binary(readCsv('fixtures/nmapro3-smoking.csv')) };
const MEASURE = { sim: 'MD', senn2: 'MD', senn: 'MD', smoking: 'OR' };

const rows = [];
function cmp(label, page, ref, tol) {
  const ok = typeof page === 'number' && Number.isFinite(page) && Math.abs(page - ref) <= tol * Math.max(1, Math.abs(ref));
  rows.push({ label, page, ref, ok }); return { ok, msg: `${label}: page ${page}, netmeta ${ref} (tolerance ${tol})` };
}
const agree = (label, page, ref, tol) => { const r = cmp(label, page, ref, tol); assert.ok(r.ok, r.msg); };
const agreeAbs = (label, page, ref, tol) => { const ok = Math.abs(page - ref) <= tol; rows.push({ label, page, ref, ok }); assert.ok(ok, `${label}: page ${page}, netmeta ${ref} (absolute tolerance ${tol})`); };
const disagree = (name, fn) => test(name, { todo: 'page and netmeta differ; see the test header' }, fn);

const analyses = {};
function run(key) {
  if (analyses[key]) return analyses[key];
  const net = REF.nets[key], estimator = key.split('_').pop(), d = net.data;
  const st = DATA[d === 'senn2' ? 'senn2' : d];
  const r = X.FrequentistNMA.analyze(st, { reference: net.reference, effectMeasure: MEASURE[d], estimator, smallStudyCorrection: 'none', predictionIntervals: true });
  assert.equal(r.notComputable.length, 0, `${key}: studies dropped by the page: ${r.notComputable}`);
  return (analyses[key] = r);
}

for (const key of Object.keys(REF.nets)) {
  const net = REF.nets[key];
  test(`${key}: tau2, Q, df, I2 vs netmeta`, () => {
    const r = run(key), h = r.heterogeneity;
    agree('tau2', r.tau2, net.tau2, key.includes('REML') || key.includes('_ML') ? 1e-5 : 1e-8);
    agree('Q', h.Q, net.Q, 1e-7); agree('df', h.df, net.df, 0);
    agree('I2 (%)', h.I2, net.I2 * 100, 1e-6);
  });
  test(`${key}: league table (estimate, SE, 95% CI of every contrast) vs netmeta`, () => {
    const r = run(key), tr = r.leagueTable.treatments, T = r.leagueTable.table;
    assert.deepEqual([...tr].sort(), [...net.treatments].sort());
    let n = 0;
    tr.forEach((ti, i) => tr.forEach((tj, j) => {
      if (i === j) return;
      const c = T[i][j], tol = 1e-6;
      agree(`TE ${ti}:${tj}`, c.estimate, net.TE[ti][tj], tol); agree(`SE ${ti}:${tj}`, c.se, net.seTE[ti][tj], tol);
      agree(`lower ${ti}:${tj}`, c.ci_lower, net.lower[ti][tj], 1e-5); agree(`upper ${ti}:${tj}`, c.ci_upper, net.upper[ti][tj], 1e-5);   // page z = 1.96 to its own tail function; netmeta qnorm
      n++;
    }));
    assert.equal(n, tr.length * (tr.length - 1));
  });
  test(`${key}: 95% prediction interval vs the reference (t on df.Q) vs netmeta`, () => {
    const r = run(key);
    if (!(net.df >= 2)) return;
    for (const t of net.treatments) {
      if (t === net.reference) continue;
      const e = r.effects.effects[t];
      agree(`pi lower ${t}`, e.pi_lower, net.predLower[t], 1e-6); agree(`pi upper ${t}`, e.pi_upper, net.predUpper[t], 1e-6);
    }
  });
  test(`${key}: P-scores vs netrank`, () => {
    const r = run(key), rk = X.TreatmentRanking.rank(r.effects, r.treatments, 'lower', { nSim: 2000, seed: 20261223 });
    for (const x of rk) agree(`P-score ${x.treatment}`, x.pScore, net.pscore[x.treatment], 1e-6);
  });
  // The page's rank probabilities come from its own simulation. For a normal-theory model the SUCRA of a treatment equals its P-score
  // (the mean over comparators of P(better)), and netmeta's simulated SUCRA agrees with its P-score. The page used to draw each
  // contrast against the reference independently (smoking cessation D: 0.187 against 0.162, 3 of 8 networks); the draws now use the
  // full covariance matrix (Cholesky), and all 8 networks agree.
  test(`${key}: SUCRA from the page's simulated rank probabilities vs netrank(method = "SUCRA", nsim = 20000)`, () => {
    const r = run(key), nSim = 20000, rk = X.TreatmentRanking.rank(r.effects, r.treatments, 'lower', { nSim, seed: 20261223 }), n = rk.length;
    for (const x of rk) {
      let cum = 0, sucra = 0;
      for (let q = 0; q < n - 1; q++) { cum += x.rankProbs[q]; sucra += cum; }
      sucra /= (n - 1);
      agree(`SUCRA ${x.treatment}`, sucra, net.sucra[x.treatment], 0.02);   // two Monte Carlo estimates, 20000 draws each: SE about 0.003 each
    }
  });
  test(`${key}: the page's "SUCRA (%)" column (it is P-score x 100) vs netrank SUCRA x 100, within 1 point (netmeta's own simulation error is about 0.4)`, () => {
    const r = run(key), rk = X.TreatmentRanking.rank(r.effects, r.treatments, 'lower', { nSim: 2000, seed: 20261223 });
    for (const x of rk) agreeAbs(`SUCRA column ${x.treatment}`, x.sucra, net.sucra[x.treatment] * 100, 1);
  });
}
for (const key of Object.keys(REF.splits)) {
  test(`${key}: node-splitting (direct, indirect, difference, p) vs netsplit`, () => {
    const r = run(key), pageRows = r.consistency;
    assert.ok(Array.isArray(pageRows) && pageRows.length > 0);
    const byKey = Object.fromEntries(pageRows.map(c => [c.t1 + ':' + c.t2, c]));
    let n = 0;
    for (const e of REF.splits[key].filter(x => x.direct !== null && x.indirect !== null)) {   // the page splits only comparisons that have both direct and indirect evidence
      const [a, b] = e.comp.split(':'), flip = a > b, pk = flip ? `${b}:${a}` : `${a}:${b}`, c = byKey[pk];
      assert.ok(c, `page has no split for ${pk}`);
      const sg = flip ? -1 : 1;   // the page orients t1:t2 alphabetically, netmeta as in the comparison label
      agree(`direct ${e.comp}`, c.directEstimate, sg * e.direct, 1e-6); agree(`seDirect ${e.comp}`, c.directSE, e.seDirect, 1e-6);
      agree(`indirect ${e.comp}`, c.indirectEstimate, sg * e.indirect, 1e-6); agree(`seIndirect ${e.comp}`, c.indirectSE, e.seIndirect, 1e-6);
      agree(`diff ${e.comp}`, c.difference, sg * e.diff, 1e-6); agree(`p ${e.comp}`, c.pValue, e.p, 1e-6);
      n++;
    }
    assert.ok(n > 0);
  });
}
test('rows compared are printed on request', () => {
  if (process.env.NMA_PRINT) for (const r of rows) console.log(`${r.ok ? 'ok  ' : 'DIFF'} ${r.label}: page ${r.page}, netmeta ${r.ref}`);
  assert.ok(rows.length > 200);
});
