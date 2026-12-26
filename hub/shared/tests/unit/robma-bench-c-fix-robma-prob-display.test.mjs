// RoBMA 5.0.0 register, class F5 (last line: "posterior probabilities printed as exactly 1.000 or 0.000").
// robma page: P(effect), P(tau > 0) and the four posterior model probabilities are written with toFixed(3), so a
// probability of 0.9999999999999926 reads "1.000" and one of 2.4e-83 reads "0.000". With four models of positive prior
// weight and finite likelihoods no posterior probability is exactly 0 or 1.
// Reference (python/numpy, Gauss-Legendre on the tau scale, log-sum-exp; see robma-bench-c-bayes-factors.test.mjs on
// the lane branch): log posterior model probabilities
//   40 precise concordant studies: H0FE -128634.03, H1FE -0.0016486, H0RE -190.2509, H1RE -6.4087  (P(effect) = 1 - 2.4e-83)
//   200 exact-null precise studies: H0FE -0.00014168, H1FE -9.5571, H0RE -9.5533, H1RE -19.1077     (P(effect) = 7.07e-5)
// Run: node --test hub/shared/tests/unit/robma-bench-c-fix-robma-prob-display.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
function robmaPage() {
  const els = {};
  const mk = (id) => ({ id, value: '', _h: '', get innerHTML() { return this._h; }, set innerHTML(v) { this._h = String(v); },
    get textContent() { return this._h.replace(/<[^>]*>/g, '').replace(/&gt;/g, '>').replace(/&lt;/g, '<'); }, set textContent(v) { this._h = String(v); }, style: {},
    addEventListener(t, f) { this['on' + t] = f; }, appendChild() {}, removeChild() {}, click() {}, setAttribute() {} });
  const document = { getElementById: (id) => els[id] || (els[id] = mk(id)), querySelector: () => null, createElement: () => mk(''), body: mk('body'), readyState: 'loading', addEventListener() {} };
  const sb = { document, console }; sb.window = sb; vm.createContext(sb);
  for (const m of read('robma/index.html').matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)) {
    if (m[1] && !(m[1] === '../shared/robma.js' || !m[1].includes('/'))) continue;
    vm.runInContext(m[1] ? read(path.join('robma', m[1])) : m[2], sb);
  }
  return { sb, els, type(rows) { els['f-data'].value = rows.map((r, i) => `S${i + 1}, ${r[0]}, ${r[1]}`).join('\n'); els['f-data'].oninput(); } };
}
const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const probs = (p) => [...p.els['model-body'].innerHTML.matchAll(/<tr><td>[^<]*<\/td><td>([^<]*)<\/td>/g)].map((m) => m[1].replace(/&gt;/g, '>').replace(/&lt;/g, '<'));

test('a posterior probability that is not 1 is not printed as 1.000', () => {
  const p = robmaPage(); p.type(rep(40, (i) => [0.8 + 0.001 * (i % 5), 0.01]));
  const r = p.sb._almLastRoBMA();
  assert.ok(r.pInclEffect < 1 && r.pInclEffect > 0.999999);            // stored value: 0.9999999999999926
  const head = p.els.headline.textContent;
  assert.doesNotMatch(head, /P\(effect\) = 1\.000/, head);
  assert.match(head, /P\(effect\) > 0\.999/, head);
  assert.match(head, /P\(τ>0\) = 0\.002/, head);                       // an ordinary probability keeps its 3 decimals
  assert.deepEqual(probs(p), ['< 0.001', '0.998', '< 0.001', '0.002']); // reference: e^-128634, 0.99835, 2.4e-83, 0.00165
});

test('a posterior probability that is not 0 is not printed as 0.000', () => {
  const p = robmaPage(); p.type(rep(200, () => [0, 0.001]));
  const r = p.sb._almLastRoBMA();
  assert.ok(Math.abs(r.pInclEffect / 7.0705691e-5 - 1) < 1e-6);        // reference 7.07057e-5
  const head = p.els.headline.textContent;
  assert.doesNotMatch(head, /P\([^)]*\) = 0\.000/, head);
  assert.match(head, /P\(effect\) < 0\.001/, head); assert.match(head, /P\(τ>0\) < 0\.001/, head);
  assert.deepEqual(probs(p), ['> 0.999', '< 0.001', '< 0.001', '< 0.001']);   // reference: 0.99986, 7.07e-5, 7.10e-5, 5.0e-9
});

test('ordinary probabilities keep 3 decimals (default example: R reference in robma-parity.spec.mjs)', () => {
  const p = robmaPage();
  p.type([[0.10, 0.20], [0.30, 0.25], [0.50, 0.18], [0.20, 0.30], [0.90, 0.22], [0.40, 0.28], [1.10, 0.35], [0.05, 0.15]]);
  assert.match(p.els.headline.textContent, /P\(effect\) = 0\.871.*P\(τ>0\) = 0\.730/);
  assert.deepEqual(probs(p), ['< 0.001', '0.270', '0.129', '0.601']);   // H0FE: 9.4e-5 (marginal 3.03e-7 of a total 3.24e-3), shown as 0.000 before
});
