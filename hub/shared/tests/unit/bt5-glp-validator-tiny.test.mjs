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
