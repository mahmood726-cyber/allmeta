// RoBMA 5.0.0 register, class F5 (censored / overflowing Bayes factors), lane C pins: what the Bayesian pages
// do NOT show on the tested inputs. Run: node --test hub/shared/tests/unit/robma-bench-c-bayes-factors.test.mjs
//
// Independent reference (no code shared with the pages): python + numpy, written for this bench.
//   mu integrated in closed form (normal prior, or flat), tau by 64-point Gauss-Legendre on the TAU scale over
//   log-spaced intervals (40 per decade from 1e-14 to 1e6, plus [0, 1e-14], plus a cut at a uniform prior's upper
//   end), everything by log-sum-exp. A 97-per-decade grid gives the same digits. The pages integrate in u = log tau
//   with adaptive Simpson (robma) or composite Gauss-Legendre (bayesian-ma, bma-tau-priors).
// R was not available in the container (apt has no r-base), so there is no R column here.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const require = createRequire(import.meta.url);
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

// ---------- robma page in a vm (every script of robma/index.html except the WebR runner and the hub helpers) ----------
function robmaPage() {
  const els = {};
  const mk = (id) => ({ id, value: '', _h: '', get innerHTML() { return this._h; }, set innerHTML(v) { this._h = String(v); },
    get textContent() { return this._h.replace(/<[^>]*>/g, ''); }, set textContent(v) { this._h = String(v); }, style: {}, hidden: false,
    addEventListener(t, f) { this['on' + t] = f; }, appendChild() {}, removeChild() {}, click() {}, setAttribute() {},
    querySelector: () => mk(''), parentNode: { insertBefore() {} } });
  const document = { getElementById: (id) => els[id] || (els[id] = mk(id)), querySelector: () => null, createElement: () => mk(''),
    body: mk('body'), readyState: 'loading', addEventListener() {} };
  const sb = { document, console }; sb.window = sb; vm.createContext(sb);
  const html = read('robma/index.html');
  for (const m of html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)) {
    if (m[1] && !(m[1] === '../shared/robma.js' || !m[1].includes('/'))) continue;
    vm.runInContext(m[1] ? read(path.join('robma', m[1])) : m[2], sb);
  }
  return { sb, els, type(rows) { els['f-data'].value = rows.map((r, i) => `S${i + 1}, ${r[0]}, ${r[1]}`).join('\n'); els['f-data'].oninput(); } };
}
// the page's 4-significant-digit exponent form, rebuilt here from a log value (independent of robma/format.js)
function sci(l) { const l10 = l / Math.LN10; let e = Math.floor(l10), m = 10 ** (l10 - e); let s = m.toFixed(3); if (s === '10.000') { e += 1; s = '1.000'; } return s + 'e' + (e >= 0 ? '+' : '-') + Math.abs(e); }
const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// Reference log marginal likelihoods (H0FE, H1FE, H0RE, H1RE), mu ~ N(0, 1), tau ~ Half-N(0, 1); python as above.
const ROBMA = [
  { id: 'y = (-1000, 1000), se 1', rows: [[-1000, 1], [1000, 1]],
    lml: [-1000001.8378770665, -1000002.3871832107, -1422.805414380007, -1422.8061214862], lbfE: -0.0007071061929764255, lbfH: 998579.269509982 },
  { id: 'y = (1000, 1000), se 1', rows: [[1000, 1], [1000, 1]],
    lml: [-1000001.8378770665, -333335.72051654407, -1422.805414380007, -1421.8039976601792], lbfE: 1.00141671982783, lbfH: 331914.229399754 },
  { id: '40 precise concordant studies', rows: rep(40, (i) => [0.8 + 0.001 * (i % 5), 0.01]),
    lml: [-128493.75073388868, 140.27805375229624, -49.97120440691117, 133.8710223131255], lbfE: 190.2509067147056, lbfH: -6.407031439170737 },
  { id: 'exact null, k = 3', rows: [[0, 1], [0, 1], [0, 1]],
    lml: [-2.756815599614018, -3.4499627801739634, -3.327938356829094, -3.9244253940641034], lbfE: -0.6571680821079835, lbfH: -0.5378537064515316 },
  { id: 'exact null, 200 precise studies', rows: rep(200, () => [0, 0.001]),
    lml: [1197.763349155493, 1188.2064351907368, 1188.2101977377304, 1178.6558090147385], lbfE: -9.55691378530787, lbfH: -9.553151238987994 },
  { id: '40 studies at +-50, se 0.01', rows: rep(40, (i) => [(i % 2 ? 1 : -1) * 50, 0.01]),
    lml: [-499999852.5507339, -499999859.00034505, -467.51481434336915, -467.57799524465895], lbfE: -0.06318090128979748, lbfH: 499999385.69639534 },
];
const M = ['H0FE', 'H1FE', 'H0RE', 'H1RE'];
const closeLog = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(b)), `${msg}: page ${a}, reference ${b}`);

for (const c of ROBMA) {
  test(`robma page, ${c.id}: one Bayes factor in the headline, the stored result, the JSON export and the R check script`, () => {
    const p = robmaPage(); p.type(c.rows);
    const r = p.sb._almLastRoBMA();
    assert.ok(r, 'analysed');
    M.forEach((m, j) => closeLog(r.logMarginal[m], c.lml[j], 'log marginal ' + m));
    closeLog(r.logBfEffect, c.lbfE, 'log BF10 (effect)'); closeLog(r.logBfHetero, c.lbfH, 'log BF (heterogeneity)');
    // headline: the BF is written from its log whenever the 2-decimal form cannot carry it; never Infinity, NaN, 0.00 or a dash
    const head = p.els.headline.innerHTML;
    const shownE = head.split('BF<sub>10</sub> = <strong>')[1].split('</strong>')[0], shownH = head.split('Heterogeneity: BF = <strong>')[1].split('</strong>')[0];
    for (const [shown, l] of [[shownE, c.lbfE], [shownH, c.lbfH]]) {
      const bf = Math.exp(l), plain = Number.isFinite(bf) && bf < 1e5 && bf.toFixed(2) !== '0.00';
      assert.equal(shown, plain ? bf.toFixed(2) : sci(l), 'BF as shown');
      assert.doesNotMatch(shown, /Infinity|NaN|^0\.00$|—/);
    }
    // direction: BF10 is H1 over H0 (above 1 = for an effect), and the chip agrees with it
    assert.equal(/BF<sub>10<\/sub>[^<]*<strong>[^<]*<\/strong> <span class='chip y'>/.test(head), c.lbfE >= 0, 'effect chip direction');
    // marginal-likelihood column: from the logs, so no 0 or Infinity even where exp() under/overflows
    const cells = [...p.els['model-body'].innerHTML.matchAll(/<tr><td>[^<]*<\/td><td>([^<]*)<\/td><td>([^<]*)<\/td><\/tr>/g)].map((m) => m[2]);
    assert.deepEqual(cells, c.lml.map(sci));
    // JSON export: the log-scale values are finite numbers and equal the stored result
    const ex = JSON.parse(p.sb.__almRoBMAExport()).result;
    assert.equal(ex.logBfEffect, r.logBfEffect); assert.equal(ex.logBfHetero, r.logBfHetero);
    M.forEach((m) => assert.equal(ex.logMarginal[m], r.logMarginal[m]));
    // R check script: the page values it compares are the log BFs and log marginal likelihoods at full precision
    const script = p.sb.__almRoBMARScript();
    const line = script.split('\n').find((l) => l.startsWith('page <- list('));
    assert.ok(line.includes('logBFe = ' + String(r.logBfEffect) + ',') && line.includes('logBFh = ' + String(r.logBfHetero) + ','));
    assert.ok(line.includes('logml = c(' + M.map((m) => String(r.logMarginal[m])).join(', ') + ')'));
    assert.doesNotMatch(line, /Inf|NaN|NA\b/);
  });
}

test('robma page: k = 1 is refused everywhere (no table, no stored result, no export, no R script)', () => {
  const p = robmaPage(); p.type([[0.5, 0.1]]);
  assert.equal(p.els.headline.textContent, 'Enter at least 2 studies.');
  assert.equal(p.els['model-body'].innerHTML, '');
  assert.equal(p.sb._almLastRoBMA(), null); assert.equal(p.sb.__almRoBMAExport(), null); assert.equal(p.sb.__almRoBMARScript(), null);
});

test('robma page: the full-RoBMA R script never carries a moderator, formula or contrast argument (F1, F3 not reachable)', () => {
  const p = robmaPage();
  for (const measure of ['SMD', 'OR', 'RR', 'HR', 'ZCOR']) {
    const code = p.sb.RobmaFullR.build([-1000, 1000, 0.25], [1, 1, 0.5], measure);
    const call = code.split('\n').find((l) => l.startsWith('fit <- RoBMA('));
    assert.ok(call, 'one RoBMA() call');
    assert.match(call, /^fit <- RoBMA\(yi = y, sei = se, measure = "[A-Z]+", prior_effect = prior\("normal", list\(0, 1\)\), prior_heterogeneity = prior\("normal", list\(0, 1\), truncation = list\(0, Inf\)\), seed = 1\)$/);
    assert.doesNotMatch(code, /mods|formula|contrast|~|RoBMA\.reg|brma|\bBMA\(/);
    assert.equal((code.match(/RoBMA\(/g) || []).length, 1);
    assert.ok(code.includes('y  <- c(-1000, 1000, 0.25)') && code.includes('se <- c(1, 1, 0.5)'));
  }
});

// ---------- bayesian-ma: full Bayesian fit (bayes-full.js), Bayes factors H0 : H1 ----------
// Reference (python as above), tau ~ half-normal(0.5), mu ~ N(0, 4^2) (the panel's defaults):
//   log BF(tau = 0) = log p(y | tau = 0) - log p(y);  log BF(mu = 0) = log p(y | mu = 0) - log p(y).
const BMA = [
  { id: 'y = (-1000, 1000), se 1', y: [-1000, 1000], se: [1, 1], logml: -2834.8476134117295, tau0: -997168.7385174354, mu0: 0.022137768301035976, tol: 1e-3 },
  { id: '40 precise concordant studies', y: rep(40, (i) => 0.8 + 0.001 * (i % 5)), se: rep(40, () => 0.01), logml: 133.47937313533998, tau0: 5.713888501847492, mu0: -183.7537654910766, tol: 1e-9 },
  { id: 'exact null, k = 3', y: [0, 0, 0], se: [1, 1, 1], logml: -4.875713416441695, tau0: 0.17298766777236363, mu0: 1.8763476290189445, tol: 1e-9 },
  { id: '40 studies at +-50, se 0.01', y: rep(40, (i) => (i % 2 ? 1 : -1) * 50), se: rep(40, () => 0.01), logml: -771.000817253223, tau0: -499999089.385821, mu0: 0.8217887676399869, tol: 1e-6 },
];
const BF = require(path.join(ROOT, 'bayesian-ma/bayes-full.js'));
for (const c of BMA) {
  test(`bayesian-ma full fit, ${c.id}: Bayes factors are written from their logs, in the labelled direction`, () => {
    const r = BF.fit(c.y.map((y, i) => ({ y, se: c.se[i] })), { tauPrior: { type: 'halfnormal', scale: 0.5 }, muPrior: { type: 'normal', mean: 0, sd: 4 } });
    // (tol: 1e-3 / 1e-6 where the posterior of tau sits 50 or more prior SDs out; the page's grid is coarser there)
    for (const [k, v] of [['logml', c.logml], ['log_bf_tau0', c.tau0], ['log_bf_mu0', c.mu0]])
      assert.ok(Math.abs(r[k] - v) <= c.tol * Math.max(1, Math.abs(v)) || Math.abs(r[k] - v) <= c.tol, `${k}: page ${r[k]}, reference ${v}`);
    const html = BF.renderHTML(r, []);
    assert.ok(html.includes('Bayes factors (H0 : H1) and marginal likelihood'), 'direction stated in the caption');
    const cell = (name) => html.split('<th scope="row">' + name + '</th><td>')[1].split('</td>')[0];
    for (const [name, l] of [['BF for tau = 0', r.log_bf_tau0], ['BF for mu = 0', r.log_bf_mu0]]) {
      const s = cell(name);
      assert.doesNotMatch(s, /Infinity|NaN|n\/a|^0$/, name + ' shown as ' + s);
      if (Math.abs(l / Math.LN10) >= 4) {   // beyond 1e+-4 the page writes mantissa and exponent from the log
        const m = /^(\d\.\d{3})e([+-]\d+)$/.exec(s); assert.ok(m, name + ' shown as ' + s);
        const ref = (name === 'BF for tau = 0' ? c.tau0 : c.mu0) / Math.LN10;
        assert.ok(Math.abs((Math.log10(Number(m[1])) + Number(m[2])) - ref) <= Math.max(5e-4, c.tol), `${name}: shown ${s}, reference log10 ${ref}`);
      } else assert.equal(s, Number(Math.exp(l).toPrecision(4)).toString());
    }
    // H0 : H1 means below 1 when the data contradict H0 (tau = 0 with wild heterogeneity; mu = 0 with a clear effect)
    if (c.id.startsWith('y = (-1000') || c.id.startsWith('40 studies at')) assert.ok(r.log_bf_tau0 < -1e5);
    if (c.id.startsWith('40 precise')) assert.ok(r.log_bf_mu0 < -100 && r.log_bf_tau0 > 0);
  });
}
test('bayesian-ma full fit: only a non-finite log BF prints as Infinity or 0', () => {
  assert.equal(BF.fmtBF(900), '7.329e+390'); assert.equal(BF.fmtBF(-800), '3.668e-348');   // exp(900), exp(-800): 10^(l / ln 10) by hand
  assert.equal(BF.fmtBF(Infinity), 'Infinity'); assert.equal(BF.fmtBF(-Infinity), '0'); assert.equal(BF.fmtBF(NaN), 'n/a');
});

// ---------- bma-tau-priors: posterior model weights of the six tau priors (shared/bma-tau.js) ----------
// Reference log marginal likelihoods (flat mu integrated exactly), python as above with a cut at tau = 5 for uniform(5).
const BMT = [
  { id: 'six studies at +-15..25, v = 1', y: [-20, 20, -15, 18, 25, -22], v: [1, 1, 1, 1, 1, 1],
    lml: [-110.508881828382, -64.21585164355993, -27.966774087996015, -27.27546571183899, -26.103938804764837, -65.275583089218] },
  { id: '40 precise concordant studies', y: rep(40, (i) => 0.8 + 0.001 * (i % 5)), v: rep(40, () => 1e-4),
    lml: [135.80470623177533, 135.1115633049734, 135.5789092077188, 134.88577053441773, 42.73813446249293, 133.72791816311212] },
  { id: 'exact null, k = 3', y: [0, 0, 0], v: [1, 1, 1],
    lml: [-2.558281830660814, -2.809266322547991, -2.7926483188515645, -3.0803303913033453, -4.107270276505542, -3.679331147545] },
];
const lse = (a) => { const m = Math.max(...a); return m + Math.log(a.reduce((s, x) => s + Math.exp(x - m), 0)); };
const T = require(path.join(ROOT, 'shared/bma-tau.js'));
for (const c of BMT) {
  test(`bma-tau-priors, ${c.id}: weights follow the log marginal likelihoods, also where a weight is 1e-17 or 1e-41`, () => {
    const r = T.fit(c.y, c.v, T.defaultModels());
    assert.ok(r.ok);
    const Z = lse(c.lml), w = r.perModel.map((m) => m.weight);
    assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-12);
    c.lml.forEach((l, j) => {
      const ref = Math.exp(l - Z);
      assert.ok(Math.abs(w[j] - ref) <= 1e-8 + 1e-6 * ref, `${r.perModel[j].name}: page ${w[j]}, reference ${ref}`);
      assert.ok(w[j] > 0, 'a small weight is small, not 0');
    });
  });
}
test('bma-tau-priors, y = (-1000, 1000): weights underflow to 0 without NaN and still sum to 1', () => {
  // reference weights: halfCauchy(0.5) 0.0050204, halfCauchy(1) 0.0100409, invGamma(0.1, 0.1) 0.9849387; the other three below 1e-600
  const r = T.fit([-1000, 1000], [1, 1], T.defaultModels()), w = r.perModel.map((m) => m.weight);
  assert.ok(w.every((x) => Number.isFinite(x) && x >= 0)); assert.ok(Math.abs(w.reduce((a, b) => a + b, 0) - 1) < 1e-12);
  [[2, 0.005020433277347726], [3, 0.0100408590240286], [4, 0.9849387076986234]].forEach(([j, ref]) => assert.ok(Math.abs(w[j] - ref) < 5e-6, `${j}: ${w[j]} vs ${ref}`));
  [0, 1, 5].forEach((j) => assert.equal(w[j], 0));
});

// ---------- reverse-bayes: tail probabilities are never printed as 0 ----------
test('reverse-bayes: a p-value below the double range is "below numerical range", a tiny one keeps 3 significant digits', () => {
  const sb = { console }; sb.window = sb; sb.globalThis = sb; vm.createContext(sb);
  vm.runInContext(read('shared/reverse-bayes.js'), sb); vm.runInContext(read('reverse-bayes/presentation.js'), sb);
  const P = sb.RevBayesPresentation, A = sb.AlmReverseBayes;
  const a = A.analyze(30, 1, { alpha: 0.05 });                 // z = 30: p = erfc(30 / sqrt 2) = 9.813428e-198 (python math.erfc)
  assert.ok(Math.abs(a.pObs / 9.813428e-198 - 1) < 1e-6); assert.equal(P.probability(a.pObs), '9.81e-198');
  const b = A.analyze(40, 1, { alpha: 0.05 });                 // z = 40: p = 7.3e-350, below the smallest double
  assert.equal(b.pObs, 0); assert.equal(P.probability(b.pObs), 'below numerical range');
  assert.doesNotMatch(P.statement(Object.assign({}, b, { statement: b.statement })), /p=0\.00\b/);
  const c = A.analyze(8, 1, { alpha: 0.05 });                  // z = 8: p = 1.244192e-15, where 2 * (1 - Phi) would cancel to 0 or 1.3e-15
  assert.ok(Math.abs(c.pObs / 1.244192e-15 - 1) < 1e-6);
});
