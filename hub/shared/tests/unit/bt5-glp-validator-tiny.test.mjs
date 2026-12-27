// webr-validator (and the shared "Live R verification" box) compared browser and R with an absolute
// tolerance of 1e-4. For effects of 0.00001, for example rate differences per person-year, every R
// value was ticked: estimate -2.18e-6 "matched" 8.00e-5, and the receipt said match: true.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const html = readFileSync(new URL('../../../../webr-validator/index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const pick = name => { const i = html.indexOf('function ' + name + '('); const j = html.indexOf('\n    }\n', i); assert.ok(i > 0 && j > i, name); return html.slice(i, j + 6); };
const ctx = vm.createContext({});
vm.runInContext(['parseROutput', 'compare', 'rScript'].map(pick).join('\n') + '\nthis.x = { parseROutput, compare, rScript };', ctx);
const { parseROutput, compare, rScript } = ctx.x;
const runner = createRequire(import.meta.url)('../../../../shared/webr-runner.js');

// metafor 4.8: rma(c(-22,-31,4,-18,-42)*1e-7, sei = c(11,14,19,9,17)*1e-7, method = "DL")
const tiny = { estimate: -2.180332277e-6, se: 5.595201475e-7, ci_lb: -3.276971615e-6, ci_ub: -1.083692939e-6, tau2: 0, I2: 0, QE: 3.866220, pi_lb: null, pi_ub: null };
const text = (o, f = 1) => `estimate=${o.estimate * f}\nse=${o.se}\nci.lb=${o.ci_lb * f}\nci.ub=${o.ci_ub * f}\ntau^2=${o.tau2}\nI^2=${o.I2}\nQE=${o.QE}\n`;

test('webr-validator: a wrong value on a very small scale is a mismatch, the right one a match', () => {
  assert.equal(compare(tiny, parseROutput(text(tiny))).allMatch, true);
  const bad = compare(tiny, parseROutput(text(tiny, 1.05)));
  assert.equal(bad.allMatch, false);
  assert.equal(bad.rows.find(r => r.k === 'estimate').cls, 'mismatch');
  assert.equal(compare(tiny, parseROutput(text(tiny).replace('tau^2=0', 'tau^2=4e-13'))).allMatch, false);
});

test('webr-validator: the R script prints significant digits and scales the stopping rule', () => {
  const st = [-22, -31, 4, -18, -42].map((x, i) => ({ label: 'T' + i, est: x * 1e-7, se: [11, 14, 19, 9, 17][i] * 1e-7 }));
  const s = rScript(st, 'REML', 'z');
  assert.doesNotMatch(s, /%\.10f/);
  assert.ok(Number(/list\(threshold = ([\de.+-]+)/.exec(s)[1]) < 1e-20, s);
  assert.match(rScript(st.map(x => ({ ...x, est: x.est * 1e5, se: x.se * 1e5 })), 'REML', 'z'), /list\(threshold = 1e-12,/);
});

test('shared live-R box: the same on a very small scale; ordinary data keep the 1e-4 tolerance', () => {
  const r = { mu: tiny.estimate, se: tiny.se, ci_lb: tiny.ci_lb, ci_ub: tiny.ci_ub, tau2: 0, I2: 0 };
  assert.equal(runner.concordance({ ...r }, r).withinTol, true);
  assert.equal(runner.concordance({ ...r, mu: r.mu * 1.05 }, r).withinTol, false);
  const o = { mu: -0.218, se: 0.056, ci_lb: -0.328, ci_ub: -0.108, tau2: 0.002, I2: 12 };
  assert.equal(runner.concordance({ ...o, mu: o.mu + 1e-6 }, o).withinTol, true);
  assert.equal(runner.concordance({ ...o, mu: o.mu + 1e-3 }, o).withinTol, false);
});

// Made-up results (only the comparison is tested); "off" is moved by 0.3 SE, which is 8e-5 of the estimate itself.
test('an estimate far from zero beside its SE: 0.3 SE off is a mismatch; large units still match', () => {
  const far = { estimate: 37, se: 0.01, ci_lb: 36.9804, ci_ub: 37.0196, tau2: 0.0001, I2: 40, QE: 8, pi_lb: null, pi_ub: null };
  const off = { ...far, estimate: 37.003, ci_lb: 36.9834, ci_ub: 37.0226 };
  assert.equal(compare(far, parseROutput(text(far))).allMatch, true);
  assert.equal(compare(far, parseROutput(text(off))).allMatch, false);
  const box = o => ({ mu: o.estimate, se: o.se, ci_lb: o.ci_lb, ci_ub: o.ci_ub, tau2: o.tau2, I2: o.I2 });
  assert.equal(runner.concordance(box(far), box(far)).withinTol, true);
  assert.equal(runner.concordance(box(far), box(off)).withinTol, false);
  // effects near 1e6: a tau2 of 1e10 agrees to 12 digits, which is still an absolute difference of 0.01
  const big = { estimate: 2e5, se: 4e4, ci_lb: 121601.44, ci_ub: 278398.56, tau2: 1e10, I2: 80, QE: 25, pi_lb: null, pi_ub: null };
  const rBig = { ...big, tau2: 1e10 + 0.01 };
  assert.equal(compare(big, parseROutput(text(rBig))).allMatch, true);
  assert.equal(runner.concordance(box(big), box(rBig)).withinTol, true);
});

// metafor's Paule-Mandel root has an absolute tolerance. At 1e-15, for the effects below, R gave tau2 = 1.915e-15 where
// the root is 1.770e-15 (the page's value), and the box reported a divergence that was R's own rounding.
test('shared live-R box: the script\'s tolerance for tau2 follows the size of the variances', () => {
  const src = readFileSync(new URL('../../../../shared/webr-runner.js', import.meta.url), 'utf8');
  const i = src.indexOf('  function buildMetaforScript('), j = src.indexOf('  async function runMetafor(', i);
  assert.ok(i > 0 && j > i);
  const c = vm.createContext({}); vm.runInContext(src.slice(i, j) + ';this.build = buildMetaforScript;', c);
  const script = c.build([[-.22, .11], [-.81, .14], [.44, .19], [-.18, .09], [-.42, .17]].map(([e, s]) => ({ est: e * 1e-7, se: s * 1e-7 })), 'PM', 'adhoc');
  assert.match(script, /tl <- min\(1e-15, 1e-12\*max\(vi\)\)/);
  assert.match(script, /f <- rma\(yi, vi, method=m, test=test, control=list\(tol=tl,/);
});
