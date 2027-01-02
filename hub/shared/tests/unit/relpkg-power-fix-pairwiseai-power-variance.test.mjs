// Neighbour of the related-package register's metapower rows (a power computed from a variance that is not the
// variance of the effect size; unit scaling of a mean difference). Pairwise Pro (Pairwiseai), "Power Analysis":
// runPowerAnalysis() / autoRenderPowerAnalysis() give every study the variance 4 / (n_t + n_c), which holds only
// for a standardised mean difference with equal arms. For log odds ratios, risk differences, hazard ratios and raw
// mean differences the page's own vi is something else, so "Current Power", "Studies for 80% Power" and
// "Detectable Effect" were wrong and changed with the unit of the outcome. (Without arm sizes the page used
// round(4 / vi), which is 0 for vi > 8.) The search for the detectable effect was limited to 0.001 .. 2 outcome units.
// Expected: the z test with the studies' own variances; with tau2 = 0 and equal vi, SE = sqrt(vi / k).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..', '..', '..', '..');
function Phi(z) { if (z < -12) return 0; if (z > 12) return 1; const n = 20000, a = -12, h = (z - a) / n; let s = 0; const f = (x) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
  for (let i = 0; i <= n; i++) s += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * f(a + i * h); return s * h / 3; }
const Z975 = 1.959963984540054, Z80 = 0.8416212335729143, zPower = (ncp) => 1 - Phi(Z975 - ncp) + Phi(-Z975 - ncp);
function load(file) {
  const src = readFileSync(join(root, 'Pairwiseai', file), 'utf8');
  const fn = (name) => { const at = src.indexOf('function ' + name + '('); assert.ok(at >= 0, name + ' in ' + file); let i = src.indexOf('{', src.indexOf(')', at)), d = 0; for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}' && --d === 0) break; } return src.slice(at, i + 1); };
  const ctx = { Math, Number, Array, Object, console, document: { getElementById: () => null }, getElementByIds: () => null, showToast: () => {}, Plotly: { newPlot: () => {} }, getComputedStyle: () => ({ getPropertyValue: () => '' }), AppState: {}, seen: null };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(join(root, 'shared', 'upper-tail.js'), 'utf8'), ctx);
  vm.runInContext('function pnorm(z) { return 1 - AlmTail.pnormUpper(z); } function qnorm(p) { let lo = -40, hi = 40; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (pnorm(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; }', ctx);
  vm.runInContext(['metaAnalysisPower', 'requiredStudies', 'powerCurve', 'findDetectableEffect', 'powerAvgN', 'runPowerAnalysis', 'autoRenderPowerAnalysis'].map(fn).join('\n') + '\nfunction renderPowerAnalysis(o, theta) { seen = { o: o, theta: theta, power: metaAnalysisPower(o.k, Math.abs(theta), o.avgN || 100, o.tau2 || 0).power, need: requiredStudies(Math.abs(theta), o.avgN || 100, o.tau2 || 0, .8).requiredK, detect: findDetectableEffect(o.k, o.avgN || 100, o.tau2 || 0) }; }', ctx);
  return (studies, theta, tau2 = 0, which = 'autoRenderPowerAnalysis') => { ctx.AppState.results = { studies, k: studies.length, tau2, pooled: { theta } }; ctx.seen = null; vm.runInContext(which + '()', ctx); return ctx.seen; };
}
const rep = (k, s) => Array.from({ length: k }, () => ({ ...s }));

for (const file of ['app.js', 'app.min.js', 'TruthCert-PairwisePro-v1.0-bundle.html', 'TruthCert-PairwisePro-v1.0-dist.html', 'TruthCert-PairwisePro-v1.0-min.html']) {
  test(`${file}: log odds ratio, 10 studies of 100 + 100 with variance 0.2, pooled -0.3: power 56%, not 100%`, () => {
    const run = load(file), want = zPower(0.3 / Math.sqrt(0.2 / 10));                    // z = 2.12
    assert.ok(Math.abs(want - 0.564) < 0.001);
    // autoRenderPowerAnalysis() is what the shipped pages run (it fills the card when the Advanced tab opens).
    // The first runPowerAnalysis() in each file got the same edit, but on the pages a later script defines
    // runPowerAnalysis() again and that one answers the button (see the tests at the end of this file).
    for (const which of ['runPowerAnalysis', 'autoRenderPowerAnalysis']) {
      const s = run(rep(10, { yi: -0.3, vi: 0.2, n_t: 100, n_c: 100 }), -0.3, 0, which);
      assert.ok(Math.abs(s.power - want) < 1e-6, `${which}: power ${s.power}, by hand ${want}`);
      // studies like these for 80%: (z_a + z_b)^2 * 0.2 / 0.09 = 17.4 -> 18
      assert.equal(s.need, 18);
    }
  });
  test(`${file}: mean difference: the power does not change with the unit of the outcome, with or without arm sizes`, () => {
    const run = load(file), want = zPower(5 / Math.sqrt(9 / 5));                        // -5 mmHg, variance 9 per study, 5 studies: z = 3.73
    for (const c of [1, 1e-3, 1e3]) for (const arms of [{ n_t: 50, n_c: 50 }, {}]) {
      const s = run(rep(5, { yi: -5 * c, vi: 9 * c * c, ...arms }), -5 * c);
      assert.ok(Math.abs(s.power - want) < 1e-6, `unit x ${c}, arms ${JSON.stringify(arms)}: power ${s.power}, by hand ${want}`);
      // detectable with 80% power: (z_a + z_b) * SE = 2.8016 * sqrt(9 / 5) = 3.76 units
      const d = (Z975 + Z80) * Math.sqrt(9 / 5) * c;
      assert.ok(Math.abs(s.detect / d - 1) < 0.005, `unit x ${c}: detectable ${s.detect}, by hand ${d}`);
    }
  });
  test(`${file}: unequal variances and heterogeneity: SE^2 = 1 / sum(1 / (vi + tau2)), the pooled effect's own variance`, () => {
    const run = load(file), vi = [0.05, 0.1, 0.2, 0.4], st = vi.map((v) => ({ yi: 0.3, vi: v, n_t: 40, n_c: 40 }));
    const se = (v, t) => 1 / Math.sqrt(v.reduce((a, x) => a + 1 / (x + t), 0));
    for (const which of ['runPowerAnalysis', 'autoRenderPowerAnalysis']) for (const t of [0, 0.05, 2])
      assert.ok(Math.abs(run(st, 0.3, t, which).power - zPower(0.3 / se(vi, t))) < 1e-6, `${which}, tau2 = ${t}`);
    // two very precise and two small studies (third review): (harmonic mean of vi + tau2) / k gave 85.7% power and 4 studies
    const v2 = [0.001, 0.001, 0.25, 0.25], y2 = [0.1, 0.3, 0.7, 1.1];
    let t = 0; for (let i = 0; i < 500; i++) {                                              // REML by Fisher scoring
      const w = v2.map((v) => 1 / (v + t)), S = w.reduce((a, b) => a + b), mu = w.reduce((a, x, j) => a + x * y2[j], 0) / S, S2 = w.reduce((a, x) => a + x * x, 0), S3 = w.reduce((a, x) => a + x ** 3, 0);
      t = Math.max(0, t + (w.reduce((a, x, j) => a + (x * (y2[j] - mu)) ** 2, 0) - S + S2 / S) / (S2 - 2 * S3 / S + (S2 / S) ** 2));
    }
    const w = v2.map((v) => 1 / (v + t)), mu = w.reduce((a, x, j) => a + x * y2[j], 0) / w.reduce((a, b) => a + b), s = run(v2.map((v, j) => ({ yi: y2[j], vi: v })), mu, t);
    assert.ok(Math.abs(s.power - zPower(mu / se(v2, t))) < 1e-6); assert.ok(Math.abs(s.power - 0.629) < 0.001, 'power ' + s.power);
    assert.equal(s.need, 6); assert.ok(Math.abs(s.detect - (Z975 + Z80) * se(v2, t)) < 0.002, 'detectable ' + s.detect);
  });
  test(`${file}: standardised mean difference with equal arms: close to the old value (variance about 4 / n)`, () => {
    const run = load(file), v = 4 / 100 + 0.3 * 0.3 / 200, s = run(rep(8, { yi: 0.3, vi: v, n_t: 50, n_c: 50 }), 0.3);
    assert.ok(Math.abs(s.power - zPower(0.3 / Math.sqrt(v / 8))) < 1e-6); assert.ok(Math.abs(s.power - zPower(0.3 / Math.sqrt(0.04 / 8))) < 0.005);
  });
}

// ---- second review (reviewer A): which copy runs on the shipped pages ----
// Each page defines runPowerAnalysis() twice: first in the app script (the copy edited by this PR), then in a later
// inline script. Function declarations in a later script replace earlier ones, so the button "Run Power Analysis"
// runs the LAST definition. That one never used 4 / n: it takes the pooled standard error. These tests run the last
// definition and check its "Current Power" by hand, and pin the fact that it is the last one that differs.
const lastFn = (src, name) => { const at = src.lastIndexOf('function ' + name + '('); assert.ok(at >= 0, name); let i = src.indexOf('{', src.indexOf(')', at)), d = 0; for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}' && --d === 0) break; } return { at, code: src.slice(at, i + 1) }; };
for (const file of ['TruthCert-PairwisePro-v1.0-bundle.html', 'TruthCert-PairwisePro-v1.0-dist.html', 'TruthCert-PairwisePro-v1.0-min.html', 'TruthCert-PairwisePro-v1.0-fast.html']) {
  test(`${file}: the button runs the last runPowerAnalysis() in the page, and its Current Power is the z test with the pooled standard error`, () => {
    const src = readFileSync(join(root, 'Pairwiseai', file), 'utf8'), last = lastFn(src, 'runPowerAnalysis');
    // the last definition is not the app-script copy: it comes later in the page, or after the tag that loads app.js
    const first = src.indexOf('function runPowerAnalysis('), appTag = src.indexOf('<script src="app.js">');
    assert.ok(last.at > first || (appTag >= 0 && last.at > appTag), 'a later definition exists');
    assert.match(last.code, /r\.pooled\.se/); assert.doesNotMatch(last.code, /avgN|metaAnalysisPower/);
    assert.match(src, /onclick="runPowerAnalysis\(\)"/);
    const els = {}, ctx = { Math, Number, Array, Object, console, document: { getElementById: (id) => (els[id] = els[id] || { innerHTML: '' }) }, showToast: () => {}, renderPowerCurve: () => {}, AppState: {} };
    vm.createContext(ctx); vm.runInContext(readFileSync(join(root, 'shared', 'upper-tail.js'), 'utf8'), ctx);
    vm.runInContext('function pnorm(z) { return 1 - AlmTail.pnormUpper(z); }\n' + last.code, ctx);
    const shown = (studies, theta, se) => { ctx.AppState.results = { studies, k: studies.length, tau2: 0, pooled: { theta, se } }; vm.runInContext('runPowerAnalysis()', ctx); return Number(/([\d.]+)%/.exec(els.powerResults.innerHTML)[1]); };
    // log odds ratio -0.3, 10 studies with variance 0.2: SE = sqrt(0.02), z = 2.12, power 56.4% (the same example as above)
    assert.ok(Math.abs(shown(rep(10, { yi: -0.3, vi: 0.2, n_t: 100, n_c: 100 }), -0.3, Math.sqrt(0.02)) - 56.4) < 0.11);
    // the unit of the outcome does not matter: -5 mmHg, SE sqrt(9 / 5): 96.1%, also when everything is 1,000 times smaller
    for (const c of [1, 1e-3, 1e3]) assert.ok(Math.abs(shown(rep(5, { yi: -5 * c, vi: 9 * c * c }), -5 * c, Math.sqrt(9 / 5) * c) - 100 * zPower(5 / Math.sqrt(9 / 5))) < 0.11);
  });
}
test('which script copies are loaded: app.js by the -fast page, app.min.js by no shipped page; -bundle, -dist and -min carry the script inline', () => {
  const rd = (f) => readFileSync(join(root, 'Pairwiseai', f), 'utf8');
  assert.match(rd('TruthCert-PairwisePro-v1.0-fast.html'), /<script src="app\.js"><\/script>/);
  for (const f of ['TruthCert-PairwisePro-v1.0-bundle.html', 'TruthCert-PairwisePro-v1.0-dist.html', 'TruthCert-PairwisePro-v1.0-min.html']) {
    assert.doesNotMatch(rd(f), /src="app(\.min)?\.js"/); assert.ok(rd(f).includes('function autoRenderPowerAnalysis('), f);
  }
  assert.doesNotMatch(rd('TruthCert-PairwisePro-v1.0-fast.html'), /src="app\.min\.js"/);
});
