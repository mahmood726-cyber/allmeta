// Truthcert1 (TruthCert-PairwisePro): the panels PR #1058 left without an R reference.
//   E-value            calculateEValue()            EValue 4.1.4
//   NNT                clinicalTranslation()        meta::nnt()
//   Permutation CI     permutationCI()              independent base-R sign-flip interval by test inversion
//   Bayesian           bayesianMetaAnalysis(), fullMCMCBayesianMA()   bayesmeta 3.5
//   Bootstrap          bootstrapMetaAnalysis(), bcaBootstrapCI()      boot 1.3 (truthcert1-bootstrap-r-validation.R)
// truthcert1-panels-r-validation.R wrote truthcert1-panels-r-validation.json. The page is loaded as in
// truthcert1-r-validation.test.mjs. TC1_ROOT points the test at another copy of Truthcert1.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.TC1_ROOT || path.resolve(HERE, '../../../../Truthcert1');
const REF = JSON.parse(fs.readFileSync(path.join(HERE, 'truthcert1-panels-r-validation.json'), 'utf8'));
const HTML = 'TruthCert-PairwisePro-v1.0-production.html';

// ---- the page, loaded whole -------------------------------------------------------------------------------
const els = {};
const any = () => new Proxy(function () {}, {
  get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : k === 'then' ? undefined
    : k === Symbol.iterator ? function* () {} : any(),
  apply: () => any(), construct: () => any(), set: () => true,
});
const doc = new Proxy(function () {}, {
  get: (t, k) => k === 'getElementById' ? id => els[id] || any() : any()[k], set: () => true,
});
const c = vm.createContext({
  console, Math, JSON, isFinite, isNaN, parseFloat, parseInt, Number, String, Array, Object, Date, Map, Set,
  Float64Array, Symbol, Promise, Error, RegExp,
  setTimeout() {}, clearTimeout() {}, setInterval() {}, requestAnimationFrame() {},
  document: doc, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, navigator: { userAgent: 'node' },
  location: { href: '', search: '', hash: '' }, performance: { now: () => Date.now() }, Plotly: any(), alert() {},
  confirm: () => true, matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {},
});
c.window = c; c.self = c; c.globalThis = c;
for (const f of ['../shared/upper-tail.js', '../shared/ma-core.js', '../shared/heterogeneity-ci.js', 'app.min.js'])
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), c, { filename: f });

// The inline functions of the page: the text from `head` to the brace that closes it.
const html = fs.readFileSync(path.join(ROOT, HTML), 'utf8').replace(/\r\n/g, '\n');
function cut(head) {
  const i = html.indexOf(head);
  assert.ok(i >= 0, `${HTML} has no "${head}"`);
  for (let d = 0, j = html.indexOf('{', i); j < html.length; j++) {
    if (html[j] === '{') d++;
    else if (html[j] === '}' && --d === 0) return html.slice(i, j + 1);
  }
  throw new Error('not closed: ' + head);
}
c.showToast = () => {};
c.sanitizeHTML = s => String(s);
vm.runInContext(cut('function clinicalTranslation('), c, { filename: HTML });
const worst = {};
const note = (q, d, w) => { if (!(worst[q] && worst[q].d >= d)) worst[q] = { d, w }; };

test('E-value: point and confidence-limit E-values equal EValue::evalue()', () => {
  for (const e of REF.ev) {
    const smd = e.measure === 'SMD', f = x => (smd ? x : Math.log(x));
    const r = c.calculateEValue(f(e.est), f(e.lo), f(e.hi), e.measure, { rareOutcome: e.rare !== false });
    const dp = Math.abs(r.point - e.point) / e.point; let dc = Math.abs(r.ci - e.ci) / e.ci, tolCi = 1e-12;
    if (smd && e.ci > 1) {
      // EValue's MD limit is exp(0.91 d -/+ 1.78 se); the page gets the confidence limit itself, so it uses
      // 0.91 * 1.96 = 1.7836 se. The two are compared as risk ratios (RR = E^2 / (2E - 1)), allowing that 0.0036 se.
      const rr = E => Math.log(E * E / (2 * E - 1)); dc = Math.abs(rr(r.ci) - rr(e.ci)) / e.se; tolCi = 0.0037;
    }
    note('evalue point ' + e.measure, dp, e.id); note('evalue limit ' + e.measure, dc, e.id);
    assert.ok(dp <= 1e-12, `${e.id} ${e.measure} rare=${e.rare} point: page ${r.point} R ${e.point}`);
    assert.ok(dc <= tolCi, `${e.id} ${e.measure} rare=${e.rare} limit: page ${r.ci} R ${e.ci}`);
  }
});

test('NNT: 1 / |absolute risk reduction| equals meta::nnt() at the control event rate entered', () => {
  for (const n of REF.nnt) {
    const r = c.clinicalTranslation(n.effect, 0.1, n.cer, n.measure), page = 1 / Math.abs(r.absoluteRiskReduction);
    const d = Math.abs(page - Math.abs(n.nnt)) / Math.abs(n.nnt); note('nnt ' + n.measure, d, n.id);
    assert.ok(d <= 1e-10, `${n.id} ${n.measure}: page ${page} R ${n.nnt}`);
    if (Math.abs(r.absoluteRiskReduction) > 0.001) assert.equal(r.nnt, Math.round(page), n.id + ' shown value');
  }
});

test('Permutation CI: the interval is the set of effects the sign-flip test does not reject (R, test inversion)', () => {
  for (const p of REF.perm) {
    const studies = p.yi.map((y, i) => ({ yi: y, sei: Math.sqrt(p.vi[i]) }));
    const r = c.permutationCI(studies, { permReps: 1e4, seed: 12345, delta: null });
    assert.ok(r.ok, p.id + ': ' + r.reason);
    // exact enumeration on both sides when 2^k <= 10,000; otherwise two Monte Carlo runs (10,000 and 50,000 sign patterns)
    const width = p.ci[1] - p.ci[0], tol = (p.exact ? 1e-6 : 0.04) * width;
    [[r.ci_lo, p.ci[0]], [r.ci_hi, p.ci[1]]].forEach(([g, ref], j) => {
      note('permutation limit ' + (p.exact ? 'exact' : 'Monte Carlo'), Math.abs(g - ref) / width, p.id);
      assert.ok(Math.abs(g - ref) <= tol, `${p.id} limit ${j}: page ${g} R ${ref}`);
    });
  }
  assert.equal(c.permutationCI([1, 2, 3, 4, 5].map(y => ({ yi: y, sei: 1 })), { permReps: 1e4, seed: 1 }).ok, false,
    'with fewer than 6 studies no sign-flip test can reach p < 0.05, so there is no 95% interval');
});

function bayesCheck(name, run, tolMean, tolQ, ids) {
  for (const b of REF.bayes.filter(b => !ids || ids.includes(b.id))) {
    const s = run(b).summary, th = s.theta || s.effect, sd = b.mu.sd, tsd = (b.tau.hi - b.tau.lo) / 4;
    const chk = (q, page, r, scale, tol) => { const d = Math.abs(page - r) / scale; note(`${name} ${q}`, d, b.id);
      assert.ok(d <= tol, `${name} ${b.id} ${q}: page ${page} R ${r} (${d.toFixed(3)} posterior SDs; limit ${tol})`); };
    chk('mu mean', th.mean, b.mu.mean, sd, tolMean); chk('mu median', th.median, b.mu.median, sd, tolMean);
    chk('mu sd', th.sd, b.mu.sd, sd, tolQ); chk('mu 2.5%', th.ci_lower, b.mu.lo, sd, tolQ); chk('mu 97.5%', th.ci_upper, b.mu.hi, sd, tolQ);
    chk('tau mean', s.tau.mean, b.tau.mean, tsd, tolQ); chk('tau median', s.tau.median, b.tau.median, tsd, tolQ);
    chk('tau2 mean', s.tau2.mean, b.tau2_mean, b.tau2_mean + tsd * tsd, tolQ);
    chk('tau2 2.5%', Math.sqrt(s.tau2.ci_lower), b.tau.lo, tsd, tolQ); chk('tau2 97.5%', Math.sqrt(s.tau2.ci_upper), b.tau.hi, tsd, 2 * tolQ);
    chk('P(mu < 0)', s.ddma.P_benefit, b.p_mu_neg, 1, 0.02);
    s.shrinkage_estimates.forEach((t, i) => chk('shrunken study mean', typeof t === 'number' ? t : t.shrunk_mean, b.theta[i], sd, tolQ));
  }
}
const opts = b => ({ prior_mu: b.prior_mu, prior_sd: b.prior_sd, tau2_prior: 'half_cauchy', tau2_scale: 1 });
test('Bayesian panel (2 chains x 5,000): posterior summaries equal bayesmeta within Monte Carlo error', () =>
  bayesCheck('quick', b => c.bayesianMetaAnalysis(b.yi, b.vi, { ...opts(b), chains: 2, iterations: 5000, burnin: 1000, thin: 1, seed: 20261216 }), 0.1, 0.2));
test('Full MCMC (4 chains x 20,000), two data sets: posterior summaries equal bayesmeta within Monte Carlo error', () =>
  bayesCheck('full', b => c.fullMCMCBayesianMA(b.yi, b.vi, { ...opts(b), chains: 4, iterations: 20000, burnin: 10000, thin: 2, seed: 20261216 }), 0.05, 0.1, ['B1', 'B2']));   // two data sets: a full run takes several seconds each

// ---- bootstrap functions (not reachable from the page today; checked so that they are right if they are wired up) ----
const BOOT = JSON.parse(fs.readFileSync(path.join(HERE, 'truthcert1-bootstrap-r-validation.json'), 'utf8'));
function withParkMiller(seed, f) {            // the same resamples as the R script: the page's functions draw Math.random() k times per resample
  const keep = Math.random; let s = seed;
  Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  try { return f(); } finally { Math.random = keep; }
}
test('Bootstrap: percentile, BCa and studentized limits equal the boot package on the same resamples', () => {
  for (const b of BOOT.cases) {
    // The page takes order statistics where boot interpolates between them, so limits agree to a few percent of the width.
    const near = (q, g, r, width, tol) => { const d = Math.abs(g - r) / width; note('bootstrap ' + q, d, b.id);
      assert.ok(d <= tol, `${b.id} ${b.engine} ${q}: page ${g} R ${r} (${(100 * d).toFixed(1)}% of the width)`); };
    const w = b.percentile[1] - b.percentile[0], tolQ = b.B >= 2000 ? 0.03 : 0.08;
    if (b.engine === 'bootstrapMetaAnalysis') {
      const run = m => withParkMiller(b.seed, () => c.bootstrapMetaAnalysis(b.yi, b.vi, { nBoot: b.B, ciMethod: m }));
      const pc = run('percentile'), bc = run('bca'), st = run('studentized');
      near('estimate', pc.theta, b.theta, w, 1e-10); near('bootstrap SE', pc.se_bootstrap, b.se_boot, b.se_boot, 1e-10);
      near('percentile lower', pc.ci_lower, b.percentile[0], w, tolQ); near('percentile upper', pc.ci_upper, b.percentile[1], w, tolQ);
      near('BCa lower', bc.ci_lower, b.bca[0], w, tolQ); near('BCa upper', bc.ci_upper, b.bca[1], w, tolQ);
      near('studentized lower', st.ci_lower, b.studentized[0], w, tolQ); near('studentized upper', st.ci_upper, b.studentized[1], w, tolQ);
    } else {
      const r = withParkMiller(b.seed, () => c.bcaBootstrapCI(b.yi, b.vi, 0.05, b.B));
      near('estimate (REML)', r.theta, b.theta, w, 1e-5);
      near('bias correction z0', r.bias_correction, b.z0, 1, 0.02); near('acceleration', r.acceleration, b.accel, 1, 1e-3);
      near('percentile lower (REML)', r.percentile.ci_lower, b.percentile[0], w, tolQ); near('percentile upper (REML)', r.percentile.ci_upper, b.percentile[1], w, tolQ);
      near('BCa lower (REML)', r.bca.ci_lower, b.bca[0], w, tolQ); near('BCa upper (REML)', r.bca.ci_upper, b.bca[1], w, tolQ);
    }
  }
});

test('report worst differences', () => { if (process.env.TC1_PRINT) console.log(JSON.stringify(worst, null, 1)); });
