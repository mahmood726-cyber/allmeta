// Lane D pins: p-curve page, main panel (p-curve tests and p-uniform in z units, inline script of p-curve/index.html),
// against fault classes seen in publication-bias R packages; and the state of the other p-uniform code in the repo.
//
// R package faults mirrored (puniform 0.2.8, from the audit register):
//   P2/P3 order and ties; rows that are blank, not numbers, or not significant (which k is shown, what is dropped).
//   P8/P1 puniform searches fixed intervals. The page's p-uniform COPIES puniform's interval for method P
//         (largest z - 38 to largest z + 3, with one fallback), so it too gives no value where a root exists; the
//         page keeps R's answer (a dash) and says so under the table. Pinned here as the present, R-matching state.
//   P9    p exactly .05 and .025, p of 1e-300, p below double precision, k below 3, 2,000 p-values.
//   P14   a refusal removes the earlier results.
//   P15   which p-values enter, right-skew and 33%-power tests against the published formulas written out here.
// Reference: rbug-pb-d-pcurve-ref.cjs (own normal tail and bisection; the sum of q formed without cancellation);
// stored roots in rbug-pb-d-pcurve-reference.json (rbug-pb-d-pcurve-reference-build.cjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..', '..', '..', '..');
const R = require('./rbug-pb-d-pcurve-ref.cjs');
const ref = JSON.parse(readFileSync(join(here, 'rbug-pb-d-pcurve-reference.json'), 'utf8'));
const html = readFileSync(join(root, 'p-curve', 'index.html'), 'utf8');

// the page's inline scripts, verbatim, on a small DOM stub (as p-curve/tests/engine_parity.test.cjs)
const els = {};
const makeEl = (id) => { const L = {}; return { id, value: '', innerHTML: '', textContent: '', style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} },
  addEventListener(t, f) { (L[t] = L[t] || []).push(f); }, click() { (L.click || []).forEach((f) => f({ type: 'click' })); },
  setAttribute() {}, removeAttribute() {}, getAttribute() { return null; }, appendChild() {}, append() {}, replaceChildren() {}, querySelector() { return null; }, querySelectorAll() { return []; } }; };
const document = { readyState: 'complete', getElementById(id) { return els[id] || (els[id] = makeEl(id)); }, querySelector() { return null; }, querySelectorAll() { return []; }, addEventListener() {}, createElement: () => makeEl(''), body: makeEl('body'), head: makeEl('head') };
const ctx = vm.createContext({ document, console, Math, JSON, Number, String, Array, Object, isFinite, parseFloat, parseInt });
vm.runInContext('var window = this;', ctx);
document.getElementById('test').value = 'z'; document.getElementById('df').value = '100';
for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(m[1], ctx);
const $ = (id) => document.getElementById(id);
const run = (text, family = 'z', df = 100) => { $('src').value = text; $('test').value = family; $('df').value = String(df); $('btn-run').click(); return ctx._almLastPcurve(); };
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
const set = (name) => ref.puniform.find((r) => r.set === name);

test('p-uniform (method P, z units): estimate and limits are the roots of the equations, from p = .0499 down to p = 1e-300', () => {
  let worst = 0;
  for (const name of ['typical', 'near05', 'tiny', 'p1e300', 'hackshaw7']) {
    const x = set(name), r = run(x.p.join(' '));
    worst = Math.max(worst, rel(r.pu_est, x.est), rel(r.pu_ci_lb, x.ci_lb), rel(r.pu_ci_ub, x.ci_ub));
    assert.equal(r.k, x.p.length, name);
  }
  // the limits use puniform's 7-decimal table of Irwin-Hall critical values, the same table as the reference
  assert.ok(worst < 1e-9, String(worst));
  // the B3 example (seven significant p-values of Hackshaw 1998, rounded to four digits here): 0.74 (-1.47 to 2.11)
  const h = run(set('hackshaw7').p.join(' '));
  assert.equal(h.pu_est.toFixed(2), '0.74'); assert.equal(h.pu_ci_lb.toFixed(2), '-1.47'); assert.equal(h.pu_ci_ub.toFixed(2), '2.11');
});

test('P8 copied from puniform, with a visible note: no value where the root lies outside puniform\'s search interval', () => {
  const a = set('no_root_in_R_bracket'), ra = run(a.p.join(' '));
  assert.ok(Number.isNaN(ra.pu_est) && Number.isNaN(ra.pu_ci_lb) && Number.isNaN(ra.pu_ci_ub));       // R: NA
  assert.ok(Math.abs(a.est + 471.5887) < 1e-3);                                                       // the root exists
  assert.ok(Number.isFinite(ra.pu_L0) && Number.isFinite(ra.pu_pval0));
  assert.match($('pu-body').innerHTML, /data-q="pu_est">—</);
  assert.match($('pu-body').innerHTML, /a dash means puniform finds no root in its search interval/);
  const b = set('no_lower_limit_in_R_bracket'), rb = run(b.p.join(' '));
  assert.ok(rel(rb.pu_est, b.est) < 1e-9 && Number.isNaN(rb.pu_ci_lb) && rel(rb.pu_ci_ub, b.ci_ub) < 1e-9 && b.ci_lb < -1000);
});

test('P2/P3 order and ties do not matter; blank lines, text and non-significant numbers are dropped with their counts shown', () => {
  const a = run('0.001 0.04 0.02 0.03 0.011'), b = run('0.03\n0.011\n0.04\n0.001\n0.02');
  for (const q of ['pu_est', 'pu_ci_lb', 'pu_ci_ub', 'pu_L0', 'skew_full_z', 'flat_full_z']) assert.ok(rel(a[q], b[q]) < 1e-13, q);
  assert.ok(rel(a.fisher_chisq, b.fisher_chisq) < 1e-13);
  const t = run('0.01 0.01 0.01'); assert.ok(t.k === 3 && Number.isFinite(t.pu_est) && Math.abs(t.skew_full_z - 3 * -R.qnormUpper(0.2) / Math.sqrt(3)) < 1e-9);
  const m = run('0.001\n\n0.01\nNA\n0.02,\n 0.03 \n0.04\n0.05\n0.5\n-0.01\n0\n1e-4'), clean = run('0.001 0.01 0.03 0.04 1e-4');
  assert.equal(m.k, 5); assert.equal(m.n_invalid, 2); assert.equal(m.n_numeric_excluded, 4); assert.equal(m.pu_est, clean.pu_est); assert.equal(m.fisher_p, clean.fisher_p);
  run('0.001\n\n0.01\nNA\n0.02,\n 0.03 \n0.04\n0.05\n0.5\n-0.01\n0\n1e-4');
  assert.match($('input-note').innerHTML, /5 p-values with 0 &lt; p &lt; \.05 used; 4 excluded \(not 0 &lt; p &lt; \.05\); 2 not read as numbers: <code>NA<\/code>, <code>0\.02,<\/code>/);
});

test('P9/P15 p = .05 is excluded and counted, p = .025 is in the full curve only; too few or unusably small p-values are refused in words', () => {
  const r = run('0.05 0.01 0.02 0.03'); assert.equal(r.k, 3); assert.equal(r.n_numeric_excluded, 1);
  const h = run('0.025 0.025 0.025 0.01'); assert.equal(h.k, 4); assert.equal(h.k_half, 1);
  assert.equal(run('0.01 0.02'), null); assert.match($('tests-body').innerHTML, /Need at least 3 significant/); assert.match($('pu-body').innerHTML, /Not computed/);
  assert.equal($('plot').innerHTML, '');                                                   // P14: nothing of the earlier analysis is left
  assert.equal(run('1e-324 0.01 0.02 0.03').k, 3);                                         // 1e-324 reads as 0: excluded and counted
  assert.equal(run('4e-324 0.01 0.02'), null); assert.match($('tests-body').innerHTML, /too small to analyse in double precision/);
  const none = run('0.049 0.048 0.0495 0.047 0.0499'); assert.ok(Number.isNaN(none.skew_half_z)); assert.match($('tests-body').innerHTML, /no p &lt; \.025/);
  assert.equal(run('0.01 0.02 0.03', 't', 2.5), null); assert.match($('tests-body').innerHTML, /whole number of at least 1/);
});

test('P9 2,000 p-values, and 2,000 p-values of 1e-300: every quantity is finite and the estimate is the root', () => {
  let s = 7; const u = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }, ps = [];
  for (let i = 0; i < 2000; i++) ps.push(0.05 * u() * u() + 1e-12);
  const r = run(ps.join(' ')), z = ps.map((p) => R.qnormUpper(p / 2)), one = z.map(() => 1);
  assert.ok(rel(r.pu_est, R.rootStable(z, one, R.qnormUpper(0.025), 1000)) < 1e-9);
  for (const q of ['pu_ci_lb', 'pu_ci_ub', 'pu_L0', 'pu_pval0', 'fisher_chisq', 'fisher_p', 'skew_full_z', 'skew_half_z', 'flat_full_z', 'flat_half_z']) assert.ok(Number.isFinite(r[q]), q);
  const t = run(new Array(2000).fill('1e-300').join(' '));
  assert.ok(Math.abs(t.pu_est - R.qnormUpper(0.5e-300)) < 0.1 && t.pu_ci_lb < t.pu_est && t.pu_est < t.pu_ci_ub && Number.isFinite(t.skew_full_z));
});

test('P15 right-skew and 33%-power tests equal the published formulas written out with the reference normal tail (z family)', () => {
  const ps = [0.001, 0.01, 0.02, 0.03, 0.04, 0.004, 0.012], r = run(ps.join(' ')), k = ps.length, half = ps.filter((p) => p < 0.025);
  const qn = (p) => -R.qnormUpper(p), st = (pp) => pp.reduce((a, v) => a + qn(v), 0) / Math.sqrt(pp.length), S2 = (x, m) => R.Q(x - m) + R.Q(x + m);
  assert.ok(Math.abs(r.fisher_chisq - -2 * ps.reduce((a, p) => a + Math.log(p / 0.05), 0)) < 1e-12 && r.fisher_df === 2 * k);
  assert.ok(Math.abs(r.skew_full_z - st(ps.map((p) => 20 * p))) < 1e-9 && Math.abs(r.skew_half_z - st(half.map((p) => 40 * p))) < 1e-9);
  assert.ok(Math.abs(r.skew_full_p - R.Q(-r.skew_full_z)) < 1e-12);
  const c05 = R.qnormUpper(0.025), c025 = R.qnormUpper(0.0125), ncp = R.bis((m) => S2(c05, m) - 1 / 3, 0, 10);
  assert.ok(Math.abs(r.ncp33 - ncp) < 1e-9 && Math.abs(ncp - 1.5285687) < 1e-6);
  const full = st(ps.map((p) => 1 - S2(R.qnormUpper(p / 2), ncp) / S2(c05, ncp))), hf = st(half.map((p) => 1 - S2(R.qnormUpper(p / 2), ncp) / S2(c025, ncp)));
  assert.ok(Math.abs(r.flat_full_z - full) < 1e-8 && Math.abs(r.flat_half_z - hf) < 1e-8, `${r.flat_full_z} ${full} ${r.flat_half_z} ${hf}`);
  assert.ok(Math.abs(r.flat_full_p - R.Q(-full)) < 1e-9);
  // the t family with a very large df is the z family
  const t = run(ps.join(' '), 't', 1000000); assert.ok(Math.abs(t.flat_full_z - r.flat_full_z) < 1e-4);
  // observed bins in percent: a p-value on a bin edge belongs to the bin it closes (.01 and .02 here), as ceiling(100 p) / 100
  assert.equal(Array.from(r.plot_observed, (v) => Math.round(v)).join(','), '43,29,14,14,0');
});

test('other p-uniform code in the repo: the nma-dose-response-app button stays refused (its engine searches the effect on -2 to 2 only)', () => {
  const app = readFileSync(join(root, 'nma-dose-response-app', 'app.js'), 'utf8');
  assert.match(app, /runPUniformStar: "p-uniform\* does not reproduce puniform::puni_star/);
  assert.match(app, /if \(refuseUnvalidated\(dom\.puniformResult, "runPUniformStar"\)\) return;/);
  assert.match(app, /for \(let mu = -2; mu <= 2; mu \+= 0\.05\)/);                    // the absolute grid, behind the refusal
});
