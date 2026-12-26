// p-curve: the page's p-uniform against the puniform package (0.2.8) run from its CRAN source, on 49 p-value sets
// (k = 1 to 150; flat, moderate, strong and just-significant curves; p down to 1e-320).
// Reference: p-curve/validate/puniform-source-check.R (.json). The 8 pinned cases in p-curve/tests/fixtures stay as they are.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const html = fs.readFileSync(path.join(ROOT, 'p-curve/index.html'), 'utf8');
function makeEl(id) {
  const l = {};
  return { id, value: '', innerHTML: '', textContent: '', style: {}, children: [], addEventListener(t, f) { (l[t] = l[t] || []).push(f); },
    click() { (l.click || []).forEach((f) => f({ type: 'click' })); }, setAttribute() {}, getAttribute() { return null; }, appendChild() {}, querySelector() { return null; }, querySelectorAll() { return []; } };
}
const els = {};
const document = { readyState: 'complete', getElementById(id) { return els[id] || (els[id] = makeEl(id)); }, querySelector() { return null; }, querySelectorAll() { return []; },
  addEventListener() {}, createElement: () => makeEl(''), body: makeEl('body'), head: makeEl('head') };
const ctx = vm.createContext({ document, console, Math, JSON, Number, String, Array, Object, isFinite, parseFloat, parseInt });
vm.runInContext('var window = this;', ctx);
document.getElementById('test').value = 'z'; document.getElementById('df').value = '100';
for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(m[1], ctx);
const E = ctx.PCurveEngine;
const REF = JSON.parse(fs.readFileSync(path.join(ROOT, 'p-curve/validate/puniform-source-check.json'), 'utf8'));
const KEYS = ['est', 'ci_lb', 'ci_ub', 'L0', 'pval0'];
const dist = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));

assert.equal(REF.cases.length, 49);
assert.match(REF.puniform, /^0\.2\.8/);

test('p-uniform equals puniform (bisection tolerance 1e-12) on all 49 sets, including where the package gives no value', () => {
  let n = 0;
  for (const c of REF.cases) {
    const r = E.puniformP(c.p.map((p) => E.qnormR(p / 2, false))), R = c.tol_1e12;
    assert.ok(R, `${c.id}: package returned a fit`);
    for (const k of KEYS) {
      if (R[k] == null) assert.ok(!Number.isFinite(r[k]), `${c.id} ${k}: package has no value, page shows ${r[k]}`);
      else { assert.ok(Number.isFinite(r[k]) && dist(r[k], R[k]) <= 1e-9, `${c.id} ${k}: page ${r[k]}, puniform ${R[k]}`); n++; }
    }
  }
  assert.ok(n >= 230, `values compared: ${n}`);
});

test('the package as shipped (bisection tolerance 1e-4) is within its own tolerance of the page', () => {
  let worst = 0;
  for (const c of REF.cases) {
    const r = E.puniformP(c.p.map((p) => E.qnormR(p / 2, false))), D = c.default_tol;
    for (const k of KEYS) if (D && D[k] != null && Number.isFinite(r[k])) { worst = Math.max(worst, dist(r[k], D[k])); }
    for (const k of ['L0', 'pval0']) assert.ok(dist(r[k], D[k]) <= 1e-9, `${c.id} ${k}`);   // no bisection involved
  }
  assert.ok(worst <= 5e-2, `largest distance from the default-tolerance package answer: ${worst}`);
  console.log('p-uniform: largest distance from puniform at its default bisection tolerance', worst);
});

test('the page takes z from the upper tail, so p below 1e-16 still gives an estimate (qnorm(1 - p/2) would be infinite)', () => {
  const c = REF.cases.find((x) => x.id === 'extreme p (z above 38)');
  const r = E.puniformP(c.p.map((p) => E.qnormR(p / 2, false)));
  assert.ok(Number.isFinite(r.est) && r.est > 30 && r.ci_lb < r.est && r.est < r.ci_ub);
});
