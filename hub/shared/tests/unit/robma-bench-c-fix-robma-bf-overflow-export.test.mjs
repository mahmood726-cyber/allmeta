// RoBMA 5.0.0 register, class F5 ("the same BF shown as a number in one place and Inf in another").
// robma page, y = (-1000, 1000), se = 1: the heterogeneity Bayes factor has log 998579.27 (reference below). The page
// writes it from the log as 2.927e+433677, but
//   - the JSON export gives "bfHetero": "Infinity" and "marginal": { "H0FE": 0, ... } (the table shows 5.247e-434296),
//   - the R check script ends with sprintf("BF(heterogeneity) = %.2f", exp(logBFh)), which prints Inf in R
//     (and 0.00 for a log BF below -5.3).
// Reference (python/numpy, Gauss-Legendre on the tau scale; see robma-bench-c-bayes-factors.test.mjs on the lane branch):
//   log marginals H0FE -1000001.8378770665, H1FE -1000002.3871832107, H0RE -1422.805414380007, H1RE -1422.8061214862
//   log BF(heterogeneity) 998579.269509982 = 10^433677.4664  ->  2.927e+433677
//   200 exact-null precise studies: log marginals 1197.763349155493, 1188.2064351907368, 1188.2101977377304, 1178.6558090147385
// Run: node --test hub/shared/tests/unit/robma-bench-c-fix-robma-bf-overflow-export.test.mjs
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
    get textContent() { return this._h.replace(/<[^>]*>/g, ''); }, set textContent(v) { this._h = String(v); }, style: {},
    addEventListener(t, f) { this['on' + t] = f; }, appendChild() {}, removeChild() {}, click() {}, setAttribute() {} });
  const document = { getElementById: (id) => els[id] || (els[id] = mk(id)), querySelector: () => null, createElement: () => mk(''), body: mk('body'), readyState: 'loading', addEventListener() {} };
  const sb = { document, console }; sb.window = sb; vm.createContext(sb);
  for (const m of read('robma/index.html').matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)) {
    if (m[1] && !(m[1] === '../shared/robma.js' || !m[1].includes('/'))) continue;
    vm.runInContext(m[1] ? read(path.join('robma', m[1])) : m[2], sb);
  }
  return { sb, els, type(rows) { els['f-data'].value = rows.map((r, i) => `S${i + 1}, ${r[0]}, ${r[1]}`).join('\n'); els['f-data'].oninput(); } };
}
const shownBF = (p) => p.els.headline.innerHTML.split('Heterogeneity: BF = <strong>')[1].split('</strong>')[0];
const shownMarg = (p) => [...p.els['model-body'].innerHTML.matchAll(/<td>([^<]*)<\/td><\/tr>/g)].map((m) => m[1]);
const M = ['H0FE', 'H1FE', 'H0RE', 'H1RE'];

test('JSON export: a Bayes factor beyond the double range is the value the page shows, not "Infinity"', () => {
  const p = robmaPage(); p.type([[-1000, 1], [1000, 1]]);
  assert.equal(shownBF(p), '2.927e+433677');
  const ex = JSON.parse(p.sb.__almRoBMAExport()).result;
  assert.notEqual(ex.bfHetero, 'Infinity');
  assert.equal(ex.bfHetero, '2.927e+433677');
  assert.ok(Math.abs(ex.logBfHetero - 998579.269509982) < 1e-6);
  assert.ok(Math.abs(ex.bfEffect - 0.9992931437) < 1e-9, 'a BF inside the double range stays a number');   // exp(-0.0007071061929764255)
});

test('JSON export: a marginal likelihood that underflowed or overflowed is the value the table shows, not 0 or "Infinity"', () => {
  const p = robmaPage(); p.type([[-1000, 1], [1000, 1]]);
  let ex = JSON.parse(p.sb.__almRoBMAExport()).result;
  assert.deepEqual(shownMarg(p), ['5.247e-434296', '3.029e-434296', '1.212e-618', '1.211e-618']);
  assert.deepEqual(M.map((m) => ex.marginal[m]), shownMarg(p));
  p.type(Array.from({ length: 200 }, () => [0, 0.001]));
  ex = JSON.parse(p.sb.__almRoBMAExport()).result;
  assert.deepEqual(shownMarg(p), ['1.521e+520', '1.075e+516', '1.079e+516', '7.651e+511']);
  assert.deepEqual(M.map((m) => ex.marginal[m]), shownMarg(p));
});

test('JSON export: values inside the double range are still plain numbers (default example)', () => {
  const p = robmaPage();
  p.type([[0.10, 0.20], [0.30, 0.25], [0.50, 0.18], [0.20, 0.30], [0.90, 0.22], [0.40, 0.28], [1.10, 0.35], [0.05, 0.15]]);
  const ex = JSON.parse(p.sb.__almRoBMAExport()).result, r = p.sb._almLastRoBMA();
  assert.equal(ex.bfEffect, r.bfEffect); assert.equal(ex.bfHetero, r.bfHetero);
  M.forEach((m) => assert.equal(ex.marginal[m], r.marginal[m]));
  assert.ok(Math.abs(ex.bfEffect - 6.738859) < 1e-5);                  // R reference (robma-parity.spec.mjs)
});

test('R check script: the closing BF line is written from the log BFs, not with exp()', () => {
  const p = robmaPage(); p.type([[-1000, 1], [1000, 1]]);
  const s = p.sb.__almRoBMARScript();
  assert.doesNotMatch(s, /sprintf\("BF10 = %\.2f[^\n]*exp\(logBF/, 'exp(998579) is Inf in R');
  // the script carries its own log-scale formatter (same rule as the page: 2 decimals, else d.ddde+x from the log)
  assert.match(s, /bf_txt <- function\(L\)/);
  assert.match(s, /cat\(sprintf\("BF10 = %s, BF\(heterogeneity\) = %s[^\n]*bf_txt\(logBFe\), bf_txt\(logBFh\)\)\)/);
});
