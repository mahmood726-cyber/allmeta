'use strict';
// Signed analyses of the statistics mode: fixed effect + p-uniform publication-bias test, p-uniform outputs, p-uniform*.
//   node --test p-curve/tests/signed.test.cjs
// The page's scripts run verbatim on a DOM stub, in the order index.html loads them (pcurve-*.js files and the inline scripts).
// Expected values: fixtures/signed-r-reference.json = the frozen R reference of P25 addendum 2 (R 4.6.0, puniform 0.2.8 with
// tightened optimisers, lanes pcxref/pcxref2), compared at |page - R| / max(1, |R|) <= 1e-9 (counts exact); items the protocol
// marks REFERENCE UNRESOLVED are listed per configuration and not asserted. Other expectations are closed forms or properties.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const DIR = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
const REF = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'signed-r-reference.json'), 'utf8'));

function makePage() {
  const els = {};
  function makeEl(id) {
    const listeners = {}, attrs = {};
    return { id, value: '', innerHTML: '', textContent: '', style: {}, children: [], disabled: false, hidden: false, attrs, parentNode: null,
      addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f); },
      fire(t) { (listeners[t] || []).forEach(f => f({ type: t, target: this })); }, click() { this.fire('click'); },
      setAttribute(k, v) { attrs[k] = String(v); }, getAttribute(k) { return k in attrs ? attrs[k] : null; },
      removeAttribute(k) { delete attrs[k]; }, appendChild() {}, querySelector() { return null; }, querySelectorAll() { return []; } };
  }
  const document = { readyState: 'complete', getElementById(id) { if (!els[id]) { els[id] = makeEl(id); if (/-body$/.test(id)) els[id].parentNode = makeEl(id + '-table'); } return els[id]; },
    querySelector() { return null; }, querySelectorAll() { return []; }, addEventListener() {}, createElement: () => makeEl(''),
    body: makeEl('body'), head: makeEl('head') };
  const ctx = vm.createContext({ document, console, location: { hash: '' }, setTimeout: () => 0, clearTimeout() {} });
  vm.runInContext('var window = this;', ctx);
  document.getElementById('test').value = 'z';
  document.getElementById('df').value = '100';
  // document order: <script src="pcurve-*.js"> and inline <script> blocks (other external scripts are shared UI modules, not loaded here)
  for (const m of html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)) {
    if (m[1] === undefined) vm.runInContext(m[2], ctx);
    else if (/^pcurve-[a-z-]+\.js$/.test(m[1])) vm.runInContext(fs.readFileSync(path.join(DIR, m[1]), 'utf8'), ctx, { filename: m[1] });
  }
  vm.runInContext(fs.readFileSync(path.join(DIR, 'rcheck.js'), 'utf8'), ctx);
  const $ = id => document.getElementById(id);
  return { ctx, $, E: ctx.PCurveEngine,
    run(text) { $('src').value = text; $('test').value = 'stat'; $('btn-run').click(); return ctx._almLastPcurve(); } };
}
let PAGE, PAGE_ERR;
try { PAGE = makePage(); } catch (e) { PAGE_ERR = e; }
function P() { if (PAGE_ERR) throw PAGE_ERR; return PAGE; }
const plain = x => JSON.parse(JSON.stringify(x));
const EXACT = new Set(['pb_K', 'pb_ksig', 'pu_ksig', 'star_K', 'star_ksig']);
function check(got, want, q, id) {
  if (want === null) { assert.strictEqual(got, null, `${id} ${q}: got ${got}, want null`); return; }
  if (EXACT.has(q)) { assert.strictEqual(got, want, `${id} ${q}`); return; }
  assert.ok(typeof got === 'number' && Math.abs(got - want) <= 1e-9 * Math.max(1, Math.abs(want)), `${id} ${q}: got ${got} want ${want} diff ${got - want}`);
}
const status = s => s === null ? null : { ok: s.ok, code: s.code };

test('page loads the signed engine: pubBiasP and puniStarML exist', () => {
  assert.strictEqual(typeof P().E.pubBiasP, 'function'); assert.strictEqual(typeof P().E.puniStarML, 'function');
});

for (const c of REF.configurations) test('R reference 1e-9: ' + c.id, () => {
  const r = P().run(c.text); assert.ok(r, 'refused');
  for (const s of ['pb_status', 'pu_status', 'star_status']) assert.deepStrictEqual(status(plain(r[s])), status(c[s]), `${c.id} ${s}`);
  if (c.signed_counts) for (const s of ['pb_status', 'pu_status', 'star_status']) for (const [k, n] of Object.entries(c.signed_counts)) assert.strictEqual(r[s].counts[k], n, `${c.id} ${s}.counts.${k}`);
  for (const [q, want] of Object.entries(c.values)) if (!c.unresolved.includes(q)) check(r[q] === undefined ? null : r[q], want, q, c.id);
  if (c.star_codes) assert.deepStrictEqual(plain(r.star_codes), c.star_codes, `${c.id} star_codes`);
  if (c.star_tau2_ub_at_box !== null) assert.strictEqual(r.star_tau2_ub_at_box, c.star_tau2_ub_at_box, `${c.id} star_tau2_ub_at_box`);
});

test('C4: four z = 3 -> fixed effect 3, q = .5 / Phi(3 - z_cv) (closed form)', () => {
  const E = P().E, r = P().run('z=3\nz=3\nz=3\nz=3'), zcv = 1.959963984540054, q = 0.5 / E.pnormR(3 - zcv, true);
  assert.strictEqual(r.pb_status.ok, true); check(r.fe_est, 3, 'fe_est'); check(r.fe_se, 0.5, 'fe_se'); check(r.fe_z, 6, 'fe_z'); check(r.fe_Q, 0, 'fe_Q');
  check(r.fe_ci_lb, 3 - zcv / 2, 'fe_ci_lb'); check(r.fe_ci_ub, 3 + zcv / 2, 'fe_ci_ub'); assert.strictEqual(r.pb_ksig, 4); assert.strictEqual(r.pb_K, 4);
  check(r.pb_L, (4 * q - 2) / Math.sqrt(4 / 12), 'pb_L'); check(r.pb_p, E.pnormR((4 * q - 2) / Math.sqrt(4 / 12), false), 'pb_p');
});

// independent likelihood of p-uniform* (each z ~ N(d, 1 + tau2) truncated at z_cv; significant z: right part, others: left part)
function llStar(z, d, v) {
  const E = P().E, zcv = 1.959963984540054, s = Math.sqrt(1 + v);
  return z.reduce((a, x) => a + (-0.5 * Math.log(2 * Math.PI * s * s) - (x - d) * (x - d) / (2 * s * s)) - (x > zcv ? E.pnormR((zcv - d) / s, false, true) : E.pnormR((zcv - d) / s, true, true)), 0);
}
test('C5: p-uniform* maximum: loglik equals a separately written likelihood and no grid point is higher', () => {
  const z = [2.5, 3.1, 2.2, 1.1, 0.4, 2.8, -0.3, 2.05], r = P().run(z.map(x => 'z=' + x).join('\n'));
  assert.strictEqual(r.star_status.ok, true);
  check(r.star_loglik, llStar(z, r.star_est, r.star_tau2), 'star_loglik');
  let best = -Infinity; for (let d = -8; d <= 10; d += 0.05) for (let t = 0; t <= 13; t += 0.05) best = Math.max(best, llStar(z, d, t * t));
  assert.ok(best <= r.star_loglik + 1e-12, `grid ${best} > ${r.star_loglik}`);
  // profile-likelihood CI: -2 (max over tau of l(bound, tau) - l_max) = qchisq(.95, 1) at each finite bound
  const cv = 3.841458820694124;
  for (const b of ['star_ci_lb', 'star_ci_ub']) if (r[b] !== null) { let m = -Infinity; for (let t = 0; t <= 13; t += 0.001) m = Math.max(m, llStar(z, r[b], t * t)); assert.ok(Math.abs(-2 * (m - r.star_loglik) - cv) < 1e-4, b); }
  assert.ok(r.star_pval_het >= 0 && r.star_pval_het <= 0.5); assert.strictEqual(r.star_ksig, 5); assert.strictEqual(r.star_K, 8);
});

test('STAR_K_LT_3 and PB_NO_SIG refuse only their own block', () => {
  let r = P().run('z=2.5\nz=3'); assert.deepStrictEqual(status(plain(r.star_status)), { ok: false, code: 'STAR_K_LT_3' }); assert.strictEqual(r.star_est, null);
  assert.strictEqual(r.pb_status.ok, true); assert.strictEqual(P().$('star-body').attrs['data-refused'], 'STAR_K_LT_3');
  r = P().run('z=1\nz=.5\nz=-.3'); assert.deepStrictEqual(status(plain(r.pb_status)), { ok: false, code: 'PB_NO_SIG' }); for (const q of ['fe_est', 'fe_Q', 'pb_L', 'pb_K']) assert.strictEqual(r[q], null, q);
  assert.strictEqual(r.star_status.ok, true); assert.strictEqual(P().$('sig-body').attrs['data-refused'], 'PB_NO_SIG');
});

test('S_ refusal: both counts present (zero included); the note shows only the causes that occur', () => {
  const r = P().run('z=2.5\nz=3\nt(30)=2.4\nF(3,40)=6');
  for (const s of ['pu_status', 'pb_status', 'star_status']) assert.deepStrictEqual(plain(r[s]), { ok: false, code: 'S_NO_SIGN_DF', counts: { S_NO_SIGN_DF: 1, S_NO_DIR: 0 } });
  assert.match(P().$('signed-note').innerHTML, /S_NO_SIGN_DF/); assert.ok(!/S_NO_DIR/.test(P().$('signed-note').innerHTML));
  for (const q of ['fe_est', 'pb_p', 'pu_ksig', 'star_est', 'star_loglik']) assert.strictEqual(r[q], null, q);
});

test('display: every signed value in a data-q cell with the page format; tables shown; no stale cells after a refusal', () => {
  const pg = P(), r = pg.run(REF.configurations.find(c => c.id === 'real::mccall93::R1').text), sig = pg.$('sig-body').innerHTML, star = pg.$('star-body').innerHTML;
  for (const q of ['fe_est', 'fe_se', 'fe_z', 'fe_pval1', 'fe_ci_lb', 'fe_ci_ub', 'fe_Q', 'fe_Qp', 'pb_K', 'pb_ksig', 'pb_L', 'pb_p']) assert.match(sig, new RegExp(`data-q="${q}">`), q);
  for (const q of ['star_K', 'star_ksig', 'star_est', 'star_ci_lb', 'star_ci_ub', 'star_L0', 'star_pval0', 'star_tau2', 'star_tau2_lb', 'star_tau2_ub', 'star_Lhet', 'star_pval_het', 'star_loglik']) assert.match(star, new RegExp(`data-q="${q}">`), q);
  assert.match(sig, new RegExp(`data-q="fe_est">${r.fe_est.toFixed(3)}<`)); assert.match(star, new RegExp(`data-q="star_est">${r.star_est.toFixed(3)}<`));
  assert.match(pg.$('pu-body').innerHTML, /data-q="pu_ksig">11</);
  assert.strictEqual(pg.$('sig-body').parentNode.hidden, false); assert.strictEqual(pg.$('star-body').parentNode.hidden, false);
  assert.ok(!/<script|onerror/i.test(sig + star));
  pg.run('z=2.5\nz=3\nt(30)=2.4\nF(3,40)=6');
  assert.ok(!/data-q/.test(pg.$('sig-body').innerHTML + pg.$('star-body').innerHTML), 'stale signed cells');
  pg.run('z=2.5\nz=3\nbad');
  assert.strictEqual(pg.$('sig-body').innerHTML + pg.$('star-body').innerHTML, '', 'input refusal must empty the signed bodies');
});

test('STAR_NO_CI: a missing bound is a dash, listed in star_codes, block still ok', () => {
  const c = REF.configurations.find(x => x.id === 'edge::E13'), pg = P(), r = pg.run(c.text);
  assert.strictEqual(r.star_status.ok, true); assert.deepStrictEqual(plain(r.star_codes), ['STAR_NO_CI']); assert.strictEqual(r.star_ci_lb, null);
  assert.match(pg.$('star-body').innerHTML, /data-q="star_ci_lb">—</); assert.match(pg.$('star-body').innerHTML, /STAR_NO_CI/);
  assert.match(pg.$('star-body').innerHTML, /search box/);                 // AMENDMENT_1 M7: tau2 upper bound determined by the box edge
});

// Regression (page plant PD14, lane pcx2): with the nuisance d-range narrowed to [-2, 2] the estimate (2.83) lies outside it, so the
// profile at tau = 0 must NOT be replaced by the joint maximum; Lhet must move to the reference's planted value (R, defaultbox mutation).
test('PD14 sensitivity: narrowed nuisance box moves Lhet (no clamp to the joint maximum outside the nuisance range)', () => {
  const src = fs.readFileSync(path.join(DIR, 'pcurve-signed.js'), 'utf8'), from = 'var NUIS = { dmin: box.dmin, dmax: box.dmax, T: box.T }, CI = { dlo: box.dmin, dhi: box.dmax, tlo: 0, thi: box.T };';
  assert.strictEqual(src.split(from).length, 2, 'edit site');
  const pg = makePage(), ctx = pg.ctx;
  vm.runInContext(src.replace(from, 'var NUIS = { dmin: -2, dmax: 2, T: 2 }, CI = { dlo: est - 3, dhi: est + 3, tlo: tau - 3, thi: tau + 1 };'), ctx);
  const r = pg.run(REF.configurations.find(c => c.id === 'stress::B_K005_d3_t0_none_r1').text);
  assert.ok(Math.abs(r.star_Lhet - 1.7780910188292101) < 1e-6, 'planted Lhet ' + r.star_Lhet);
  assert.ok(Math.abs(r.star_pval_het - 0.091191956574860344) < 1e-6, 'planted pval_het ' + r.star_pval_het);
  assert.strictEqual(r.star_tau2_ub, null);
});

// AMENDMENT_1 display set: k (a p-curve quantity shown in the p-uniform panel) must stay displayed when the p-uniform block is refused
// and the p-curve is computed (S_ codes, KSIG_LT_3); it is absent only when the p-curve itself is refused.
test('display set: k shown when p-uniform is refused but the p-curve is computed', () => {
  const pg = P();
  for (const [t, code] of [['z=2.5\nz=3\nt(30)=2.4\nF(3,40)=6', 'S_NO_SIGN_DF'], ['z=2.5\nz=3\nz=2.2\np=.2', 'S_NO_DIR'], ['z=-2.5\nz=-3\nz=-2.2\nz=.4', 'KSIG_LT_3']]) {
    const r = pg.run(t), b = pg.$('pu-body').innerHTML;
    assert.strictEqual(r.pu_status.code, code); assert.strictEqual(pg.$('pu-body').attrs['data-refused'], code);
    assert.ok(b.includes(`data-q="k">${r.k}<`), code + ': k not displayed'); assert.ok(b.includes('Not computed (' + code + ')'), code + ': refusal text');
  }
  pg.run('z=2.5\nz=3\nz=1'); assert.ok(!/data-q/.test(pg.$('pu-body').innerHTML), 'K_LT_3: no k');
});

test('order invariance of the signed blocks (C8)', () => {
  const t = ['z=2.5', 'z=3.1', 'z=2.2', 'z=1.1', 'z=0.4', 'z=2.8', 'z=-0.3', 'z=2.05'], a = P().run(t.join('\n')), b = P().run(t.slice().reverse().join('\n'));
  for (const q of ['fe_est', 'fe_Q', 'pb_L', 'pb_p', 'star_est', 'star_tau2', 'star_ci_lb', 'star_ci_ub', 'star_L0', 'star_Lhet', 'star_tau2_ub', 'star_loglik']) {
    if (a[q] === null) assert.strictEqual(b[q], null, q); else check(b[q], a[q], q, 'C8');
  }
});
