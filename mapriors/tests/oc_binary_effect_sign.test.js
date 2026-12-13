// node mapriors/tests/oc_binary_effect_sign.test.js [page]
// Requirement: in the binary Operating Characteristics simulator the "Mean Estimate", "Bias", "Coverage" and "MSE"
// rows are on the scale of the effect the user sets, "True treatment effect (log-OR)", which is the log odds ratio of
// treatment versus control (runSingleSimBinary draws the treatment rate as expit(logit(control) + log-OR)).
// Before this test the estimate was logit(control) - logit(treatment), the NEGATIVE of that log-OR, while bias, MSE and
// coverage compared it with the positive true value: at the default -0.50 the page showed mean estimate about +0.50,
// bias about +1.0 and a coverage near 0% for the vague prior, whose interval is a plain Wald-type interval.
// R oracle: the vague-prior estimate is logit of the Beta(0.5 + e, 0.5 + n - e) posterior means, which is exactly
// metafor escalc("OR", ai = eT, n1i = nT, ci = eC, n2i = nC, add = 1/2, to = "all") -- checked with real Rscript.
// "Power" (P(treatment better) > threshold) is not changed and is checked to stay as it was.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), os = require('os'), assert = require('assert');
const { spawnSync } = require('child_process');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
const RSCRIPT = process.env.RSCRIPT || 'Rscript';

function makeStub() {
  const fn = function () { return makeStub(); };
  return new Proxy(fn, { get(_t, p) {
    if (p === 'value') return ''; if (p === 'textContent' || p === 'innerHTML') return ''; if (p === 'checked') return false;
    if (p === 'length') return 0; if (p === 'style') return new Proxy({}, { get: () => '', set: () => true });
    if (p === 'classList') return { add() {}, remove() {}, toggle() {}, contains() { return false; } };
    if (p === 'dataset') return {}; if (p === Symbol.toPrimitive) return () => ''; if (p === 'then') return undefined;
    return makeStub(); }, set() { return true; }, apply() { return makeStub(); } });
}
function load(values) {
  const els = new Map();
  const el = id => { if (!els.has(id)) { const o = { value: values[id] ?? '', textContent: '', innerHTML: '', style: {}, disabled: false };
    els.set(id, new Proxy(o, { get(t, p) { return p in t ? t[p] : makeStub()[p]; }, set(t, p, v) { t[p] = v; return true; } })); } return els.get(id); };
  const sandbox = { document: { getElementById: el, querySelector: () => makeStub(), querySelectorAll: () => [], createElement: () => makeStub(),
      createElementNS: () => makeStub(), addEventListener() {}, removeEventListener() {}, body: makeStub(), documentElement: makeStub(), head: makeStub(), scripts: [] },
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0,
    alert() {}, console, Math, JSON, Date, parseInt, parseFloat, isFinite, isNaN, Array, Object, Number, String, Boolean,
    Infinity, NaN, undefined, Proxy, Symbol, Promise, Error, Map, Set, TextEncoder, crypto: require('crypto').webcrypto,
    Blob: function () {}, URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} } };
  sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.navigator = { userAgent: 'node' }; sandbox.location = { href: '' };
  vm.createContext(sandbox);
  const html = fs.readFileSync(page, 'utf8');
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (/\bsrc\s*=/i.test(m[1])) continue;
    vm.runInContext(m[2].replace(/^(renderHeader|autoLoadDemo)\(\);[ \t]*\r?$/gm, '//$&'), sandbox);
  }
  return { sandbox, el, run: s => vm.runInContext(s, sandbox) };
}

let pass = 0, fail = 0;
const check = (name, fn) => { try { fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ' :: ' + e.message); } };

// Fixed 2x2 tables [eT, nT, eC, nC]; the page's data draws are replaced by these counts.
const TABLES = [[30, 100, 45, 100], [12, 60, 20, 60], [0, 40, 6, 40], [55, 80, 40, 80], [25, 25, 18, 25]];
const rCode = ['suppressPackageStartupMessages(library(metafor))',
  'd <- rbind(' + TABLES.map(t => 'c(' + t.join(',') + ')').join(',') + ')',
  'e <- escalc("OR", ai = d[,1], n1i = d[,2], ci = d[,3], n2i = d[,4], add = 1/2, to = "all")',
  'cat(sprintf("%.17g", e$yi), "\\n")'];
const rf = path.join(os.tmpdir(), 'mapriors_oc_sign_' + process.pid + '.R');
fs.writeFileSync(rf, rCode.join('\n'));
const rr = spawnSync(RSCRIPT, ['--vanilla', rf], { encoding: 'utf8', timeout: 300000 }); fs.unlinkSync(rf);
if (rr.status !== 0) { console.log('FAIL Rscript/metafor not available (set RSCRIPT): ' + (rr.stderr || rr.error)); process.exit(1); }
const R = rr.stdout.trim().split(/\s+/).map(Number);
assert.strictEqual(R.length, TABLES.length);

const DEMO = [[15, 80], [22, 120], [18, 95], [25, 150], [12, 70], [30, 175], [20, 110], [28, 160]];
function app(effectSlider) {
  const a = load({ endpointType: 'binary', engineMode: 'quick', wSlider: '20', confLevel: '0.95', ocTrueEff: String(effectSlider) });
  a.sandbox.__data = DEMO.map(([events, n], i) => ({ trial: 'S' + i, events, n, rate: events / n }));
  a.run('studies = __data; mapResult = deriveMAPBinary(0.8, 0.95);');
  return a;
}

// (1) one simulated trial with fixed counts: the vague-prior estimate is metafor's log-OR (treatment vs control)
TABLES.forEach((t, i) => check('T' + (i + 1) + ' vague estimate = metafor escalc("OR", add = 1/2, to = "all") for ' + t.join('/'), () => {
  const a = app(-50);
  a.sandbox.__t = t;
  const res = a.run(`(() => { const t = __t, q = [t[2], t[0]]; let j = 0;
      const saved = seededBinomial; seededBinomial = () => q[j++];
      try { return runSingleSimBinary(() => 0.5, t[3], t[1], 0.3, -0.5, mapResult, 0.975); } finally { seededBinomial = saved; } })()`);
  const d = Math.abs(res.vague.estimate - R[i]);
  assert.ok(d < 1e-12, 'page ' + res.vague.estimate + ' vs metafor ' + R[i] + ' (|d| ' + d.toExponential(2) + ')');
  // The MAP prior only changes the control arm: borrowing pulls the control logit toward the MAP mean, so the
  // treatment-vs-control log-OR rises when the observed control logit is above the MAP mean, and falls when below.
  const ctrlLogit = Math.log((t[2] + 0.5) / (t[3] - t[2] + 0.5)), above = ctrlLogit > a.run('mapResult.map_mu');
  assert.ok((res.map.estimate - res.vague.estimate > 0) === above, 'MAP estimate ' + res.map.estimate + ' vs vague ' + res.vague.estimate
    + ': borrowing toward the MAP mean moved the log-OR the wrong way (control logit ' + ctrlLogit.toFixed(3) + (above ? ' above' : ' below') + ' the MAP mean)');
}));

// (2) the displayed table: vague prior with large arms is unbiased and covers at about the nominal rate
function simulate(a, effect, nSim) {
  a.sandbox.__eff = effect; a.sandbox.__nSim = nSim;
  return a.run(`(() => { const rng = xoshiro128ss(20260319), res = { map: [], vague: [] };
      for (let s = 0; s < __nSim; s++) { const x = runSingleSim(rng, true, 300, 300, 0.18, __eff, mapResult, 0.975); res.map.push(x.map); res.vague.push(x.vague); }
      finishOC(res); return document.getElementById('ocMetricsTable').innerHTML; })()`);
}
const row = (html, label) => { const m = new RegExp('<td>' + label + '[^<]*</td>\\s*<td>([^<]+)</td><td>([^<]+)</td>').exec(html); assert.ok(m, 'no row ' + label); return [parseFloat(m[1]), parseFloat(m[2])]; };
check('S1 true log-OR -0.50, 300 per arm, control rate 0.18 (the MAP mean): vague Mean Estimate within 0.05 of -0.50 and Bias within 0.05 of 0', () => {
  const html = simulate(app(-50), -0.5, 400);
  const [, est] = row(html, 'Mean Estimate'), [, bias] = row(html, 'Bias');
  assert.ok(Math.abs(est + 0.5) < 0.05 && Math.abs(bias) < 0.05, 'vague mean estimate ' + est + ', bias ' + bias);
});
check('S2 true log-OR -0.50, 300 per arm, control rate 0.18 (the MAP mean): vague 95% Coverage between 90% and 99%', () => {
  const [, cov] = row(simulate(app(-50), -0.5, 400), '95% Coverage');
  assert.ok(cov >= 90 && cov <= 99, 'vague coverage ' + cov + '%');
});
check('S3 true log-OR +0.50: vague Mean Estimate within 0.05 of +0.50 (sign follows the slider)', () => {
  const [, est] = row(simulate(app(50), 0.5, 400), 'Mean Estimate');
  assert.ok(Math.abs(est - 0.5) < 0.05, 'vague mean estimate ' + est);
});
check('S4 control: Power at log-OR -0.50 (treatment lowers the event rate) stays high and at +0.50 stays near 0', () => {
  const [pm, pv] = row(simulate(app(-50), -0.5, 400), 'Power'), [qm, qv] = row(simulate(app(50), 0.5, 400), 'Power');
  assert.ok(pv > 50 && pm > 50 && qv < 5 && qm < 5, 'power at -0.5: ' + pm + '/' + pv + '; at +0.5: ' + qm + '/' + qv);
});
console.log(pass + '/' + (pass + fail) + ' passed');
process.exit(fail ? 1 : 0);
