// Pinning tests: multivariate-outcomes/ (shared/multivariate-outcomes.js) against the fault classes found in the R
// package mixmeta 1.2.2 (register rows in brackets). On the inputs below the page engine does not show these
// specific faults; each test fixes that behaviour. References: an independent exact likelihood
// (helpers/rbug-mixmeta-mo-loglik.mjs) with a multistart optimum, confirmed by mixmeta 1.2.2 bscov = "unstr" in webR
// (see the fixture note), and direct algebra.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { logLik } from './helpers/rbug-mixmeta-mo-loglik.mjs';

const require = createRequire(import.meta.url);
const E = require('../../../../shared/multivariate-outcomes.js');
const FX = JSON.parse(readFileSync(new URL('./rbug-mixmeta-mo-pins.json', import.meta.url), 'utf8'));
const set = name => FX.sets.find(s => s.name === name);
const B = set('berkey98').studies;
const berkeyText = (row2) => 'outcomes: PD, AL\n' + B.map((s, i) => {
  const r = s.S[0][1] / Math.sqrt(s.S[0][0] * s.S[1][1]);
  return i === 1 && row2 ? row2(s, r) : `${s.label}, ${s.y[0]}, ${s.S[0][0]}, ${s.y[1]}, ${s.S[1][1]}, ${r}`;
}).join('\n');
const fitText = (t, opts) => { const p = E.parseText(t); if (p.error) return { ok: false, parseError: p.error }; return E.fit(E.buildData(p.outcomes, p.rows, null), opts); };

// ---- class A [row 1]: the reported fit is the optimum, not a point the search stopped at
for (const s of FX.sets) for (const method of ['REML', 'ML']) {
  test(`A: ${s.name} ${method}: the reported log-likelihood is the optimum found by an independent multistart search`, () => {
    const f = E.fit({ outcomes: s.outcomes, studies: s.studies }, { method });
    assert.equal(f.ok, true, f.error);
    const reml = method === 'REML', ref = reml ? s.reference.logLikREML_noXX : s.reference.logLikML;
    const at = logLik(s.studies, f.Sigma, reml);
    assert.ok(at.logLik > ref - 5e-7, `log-likelihood at the reported Sigma ${at.logLik} is below the reference optimum ${ref}`);
    assert.ok(at.logLik < ref + 5e-7, 'and the fixture reference is not beaten either');
    // the number shown on the page is that log-likelihood, with the constant mixmeta 1.2.2 and metafor use
    const shown = reml ? s.reference.logLikREML_mixmeta : s.reference.logLikML;
    assert.ok(Math.abs(f.logLik - shown) < 5e-7, `reported ${f.logLik}, reference ${shown}`);
    f.mu.forEach((m, j) => assert.ok(Math.abs(m - at.mu[j]) < 1e-9 * Math.max(1, Math.abs(m))));
  });
}
test('A: Berkey 1998 REML matches mixmeta/mvmeta: PD 0.3534, AL -0.3392, Psi 0.0117 / 0.0119 / 0.0327, logLik 3.69177', () => {
  const f = E.fit({ outcomes: ['PD', 'AL'], studies: B });
  assert.ok(Math.abs(f.mu[0] - 0.3534282) < 1e-6 && Math.abs(f.mu[1] + 0.3392152) < 1e-6);
  assert.ok(Math.abs(f.Sigma[0][0] - 0.0117330) < 1e-6 && Math.abs(f.Sigma[0][1] - 0.0119160) < 1e-6 && Math.abs(f.Sigma[1][1] - 0.0326513) < 1e-6);
  assert.ok(Math.abs(f.logLik - 3.69177) < 1e-5);
});

// ---- classes B, E, G [rows 2, 3, 19, 20]: a missing outcome is not an observed 0, whether or not its variance is given
test('B/G: Berkey with AL of study 2 missing: pooled AL -0.2645 (not -0.2193), logLik 3.9410, whatever is supplied for the missing entry', () => {
  const direct = E.fit({ outcomes: ['PD', 'AL'], studies: B.map((s, i) => ({ label: s.label, y: [s.y[0], i === 1 ? null : s.y[1]], S: s.S })) });   // variance and covariance still supplied
  const na = fitText(berkeyText(s => `${s.label}, ${s.y[0]}, ${s.S[0][0]}, NA, NA, NA`));
  const rTyped = fitText(berkeyText((s, r) => `${s.label}, ${s.y[0]}, ${s.S[0][0]}, NA, NA, ${r}`));
  for (const f of [direct, na, rTyped]) {
    assert.equal(f.ok, true, f.error);
    assert.ok(Math.abs(f.mu[1] + 0.264508) < 2e-6, `pooled AL ${f.mu[1]}`);      // mixmeta default fit: -0.264508
    assert.ok(Math.abs(f.mu[0] - 0.3669334) < 2e-6, `pooled PD ${f.mu[0]}`);
    assert.ok(Math.abs(f.logLik - 3.941) < 5e-4);                                  // mixmeta default 3.941; inputna = TRUE gave 1.194
    assert.equal(f.N, 9); assert.deepEqual(f.kj, [5, 4]);
  }
  // what the faulty route gives: AL of study 2 entered as an observed 0
  const zero = E.fit({ outcomes: ['PD', 'AL'], studies: B.map((s, i) => ({ label: s.label, y: [s.y[0], i === 1 ? 0 : s.y[1]], S: s.S })) });
  assert.ok(Math.abs(zero.mu[1] + 0.2193) < 5e-4, 'the fault value -0.2193 is what an observed 0 gives');
});
test('B: an effect of NA with its variance typed in is refused by name (never fitted as 0)', () => {
  const r = fitText(berkeyText(s => `${s.label}, ${s.y[0]}, ${s.S[0][0]}, NA, ${s.S[1][1]}, 0.4`));
  assert.match(r.parseError, /Row 2 \("Lindhe"\), outcome 2: give both the effect and its variance, or NA for both/);
});

// ---- class H [rows 14, 15, 42, 44]: degenerate fits are refused or flagged
test('H: one study, or an outcome reported by one study, is refused with the reason; two studies fit with warnings', () => {
  const one = E.fit({ outcomes: ['PD', 'AL'], studies: B.slice(0, 1) });
  assert.equal(one.ok, false); assert.match(one.error, /reported by 1 study; at least 2 are needed/);
  const lone = E.fit({ outcomes: ['PD', 'AL'], studies: B.map((s, i) => ({ y: [s.y[0], i === 0 ? s.y[1] : null], S: s.S })) });
  assert.equal(lone.ok, false); assert.equal(lone.refused, 'outcome_k_lt_2'); assert.equal(lone.outcome, 'AL');
  const two = E.fit({ outcomes: ['PD', 'AL'], studies: B.slice(0, 2) });
  assert.equal(two.ok, true);
  assert.ok(two.warnings.some(w => /Fewer observations \(4\) than parameters \(5\)/.test(w)));
  assert.ok(two.warnings.some(w => /rank 1 of 2 \(boundary\)/.test(w)));
});

// ---- class I [rows 21, 26]: asymmetric or impossible within-study covariance / correlation input
test('I: asymmetric covariance, correlations .9/.9/-.9, a correlation of 1.2 and a negative variance are refused', () => {
  const asym = JSON.parse(JSON.stringify(B)); asym[0].S[0][1] = 999;      // mixmeta: ignored without a message
  const a = E.fit({ outcomes: ['PD', 'AL'], studies: asym });
  assert.equal(a.ok, false); assert.match(a.error, /Study "Pihlstrom": the within-study covariance is not symmetric/);
  const rows = c => `a, 0.1,0.01, 0.2,0.01, 0.3,0.01, ${c}\nb, 0.3,0.01, 0.1,0.01, 0.2,0.01, 0.5,0.5,0.5\nc, 0.2,0.01, 0.4,0.01, 0.1,0.01, 0.5,0.5,0.5\nd, 0.25,0.01, 0.3,0.01, 0.15,0.01, 0.5,0.5,0.5`;
  const npd = fitText(rows('0.9,0.9,-0.9'));                               // eigenvalue -0.8
  assert.equal(npd.ok, false); assert.match(npd.error, /Study "a": the within-study covariance of its reported outcomes is not positive definite/);
  assert.match(fitText(rows('1.2,0.5,0.5')).parseError, /within-study correlations must lie strictly between -1 and 1/);
  assert.match(fitText('a, 0.1, -0.01, 0.2, 0.01, 0.2\nb, 0.3, 0.01, 0.1, 0.01, 0.5\nc, 0.2, 0.01, 0.4, 0.01, 0.5').parseError, /the variance must be positive/);
});

// The page's own inline script, run with a small DOM: fill the text box, press Fit, read the p column.
function renderedP(text) {
  const els = new Map(), get = id => { if (!els.has(id)) els.set(id, { value: '', innerHTML: '', textContent: '', hidden: false, checked: false, on: {},
    addEventListener(k, fn) { this.on[k] = fn; }, querySelectorAll: () => [], select() {}, setAttribute() {}, removeAttribute() {}, focus() {} }); return els.get(id); };
  const window = { AlmMultivariateOutcomes: E };
  const ctx = vm.createContext({ window, document: { getElementById: get, querySelectorAll: () => [], body: { setAttribute() {} } }, navigator: {}, setTimeout: () => 0, clearTimeout() {} });
  const html = readFileSync(new URL('../../../../multivariate-outcomes/index.html', import.meta.url), 'utf8');
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(x => x.includes('__almMVO'));
  get('src').value = text; get('wmode').value = 'given';
  vm.runInContext(script, ctx);
  get('btn-run').on.click();
  assert.equal(window.__almMVO.last && window.__almMVO.last.ok, true, get('result').innerHTML.slice(0, 300));
  return [...get('result').innerHTML.matchAll(/<td data-k="p">(.*?)<\/td>/g)].map(m => m[1]);
}

// ---- class J [rows 24, 68]: tiny p-values and outcome names containing "NA"
test('J: p-values far in the tail are not 0 until the double underflows; outcome names DNA, RNA, NA are kept', () => {
  assert.ok(Math.abs(E._pNorm2(30) / 9.813e-198 - 1) < 1e-3);             // R: 2 * pnorm(-30) = 9.813e-198
  assert.ok(E._pNorm2(8.3) > 1e-17 && E._pNorm2(8.3) < 1.1e-16);          // 1 - pnorm would already give 0 here
  // the rendered table: identical estimates near 5 with tiny variances give |z| above 40, where the double underflows to 0
  const cells = renderedP('outcomes: A, B\n' + [0, 1, 2, 3].map(i => `s${i}, ${5 + i / 1000}, 0.0001, ${0.02 * (i % 2 ? 1 : -1)}, 0.01, 0.2`).join('\n'));
  assert.equal(cells[0], '&lt; 1e-300', 'an underflowed p is shown as a bound, not as 0');
  assert.ok(Number(cells[1]) > 0.0001 && Number(cells[1]) <= 1, 'an ordinary p is shown as a number: ' + cells[1]);
  const p = E.parseText('outcomes: DNA, RNA, NA\na, 0.1,0.01, 0.2,0.01, 0.3,0.01, 0.2,0.2,0.2\nb, 0.3,0.01, 0.1,0.01, NA,NA, 0.5,,\nc, 0.2,0.01, 0.4,0.01, 0.1,0.01, 0.5,0.5,0.5\nd, 0.25,0.01, 0.3,0.01, 0.15,0.01, 0.5,0.5,0.5');
  assert.deepEqual(p.outcomes, ['DNA', 'RNA', 'NA']);
  const f = E.fit(E.buildData(p.outcomes, p.rows, null));
  assert.deepEqual(f.outcomes.map(o => o.name), ['DNA', 'RNA', 'NA']); assert.deepEqual(f.kj, [4, 4, 3]);
});
