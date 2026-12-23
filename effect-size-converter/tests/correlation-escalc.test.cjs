'use strict';
// B8: correlation-type escalc measures (correlation-escalc.js) against metafor 4.8-0 escalc fixtures
// (tests/fixtures/correlation-escalc-oracle.R -> correlation-escalc-oracle.json, generated in webR R 4.5).
// Tolerances: |JS - R| <= 1e-10 * max(1, |R|) for yi and vi of every closed-form measure (PHI, ZPHI, YUQ, YUY, RPB,
// ZPB, RBIS, ZBIS, UCOR, PCOR, ZPCOR, SPCOR, ZSPCOR). RTET/ZTET are iterative: against escalc's own Nelder-Mead answer
// |rho| diff <= 5e-5 (ZTET back-transformed with tanh) and vi relative diff <= 5e-3 when |rho| <= 0.9 (escalc's finite-difference
// Hessian drifts as |rho| -> 1); against the exact MLE (uniroot on mvtnorm::pmvnorm) yi <= 1e-10, and against the
// inverse of numDeriv's Richardson Hessian vi relative <= 1e-6.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
function load() {
  const context = {window: {}, document: {readyState: 'loading', addEventListener() {}}};
  vm.createContext(context);
  for (const file of ['../../shared/effect-size-accuracy.js', '../correlation-escalc.js'])
    vm.runInContext(fs.readFileSync(path.join(__dirname, file), 'utf8'), context);
  return context.window.AlmCorrEscalc;
}
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/correlation-escalc-oracle.json'), 'utf8'));
function run(api, c) {
  const inp = {};
  for (const [k, v] of Object.entries(c.inputs)) inp[k === 'di' && c.source === 'd' ? 'dsmd' : k] = v;
  const opts = {vtype: c.vtype || undefined, source: c.source || undefined};
  if (c.add !== null) opts.add = c.add;
  if (c.to !== null) opts.to = c.to;
  return api.compute(c.measure, inp, opts);
}
// escalc returns a usable estimate (finite yi, vi clearly above zero: |r| = 1 gives vi ~ 1e-30 of rounding noise).
// UCOR at |ri| = 1: 2F1(.; 0) = 1 exactly, so yi = +-1 and vi = 0 exactly (gsl gives that); the fixture's ~1e-14 there is
// rounding noise of the base-R 2F1 used in the cloud, so those rows must be refused.
const usable = c => !c.error && c.yi !== null && c.vi !== null && c.vi > 1e-20 &&
  !(c.measure === 'UCOR' && Math.abs(c.inputs.ri) === 1);
const CLOSED = ['PHI', 'ZPHI', 'YUQ', 'YUY', 'RPB', 'ZPB', 'RBIS', 'ZBIS', 'UCOR', 'PCOR', 'ZPCOR', 'SPCOR', 'ZSPCOR'];

test('fixture grid covers every measure, vtype and the edge cases', () => {
  const seen = new Set(cases.map(c => c.measure + ':' + (c.vtype || '')));
  for (const k of ['PHI:ST', 'PHI:LS', 'PHI:CS', 'ZPHI:ST', 'YUQ:', 'YUY:', 'RTET:', 'ZTET:', 'RPB:LS', 'RPB:ST', 'RPB:CS', 'ZPB:CS',
    'RBIS:', 'ZBIS:', 'UCOR:LS', 'UCOR:UB', 'PCOR:', 'ZPCOR:', 'SPCOR:', 'ZSPCOR:', 'RTET_EXACT:', 'BVN:']) assert.ok(seen.has(k), k);
  assert.ok(cases.length > 1000);
});

test('closed-form measures match escalc to 1e-10, and refuse exactly where escalc has no usable result', () => {
  const api = load(); let n = 0, worst = 0;
  for (const c of cases.filter(c => CLOSED.includes(c.measure))) {
    if (!usable(c)) { assert.throws(() => run(api, c), e => e.name === 'RangeError', JSON.stringify(c)); continue; }
    const r = run(api, c); n++;
    for (const k of ['yi', 'vi']) {
      const d = Math.abs(r[k] - c[k]) / Math.max(1, Math.abs(c[k]));
      worst = Math.max(worst, d);
      assert.ok(d <= 1e-10, `${c.measure} ${c.vtype} ${JSON.stringify(c.inputs)} ${k}: ${r[k]} vs ${c[k]}`);
    }
  }
  assert.ok(n > 400, 'compared ' + n);
  console.log(`closed-form: ${n} cases, max scaled |diff| ${worst.toExponential(2)}`);
});

test('RTET/ZTET: close to escalc (iterative) and exact against the tight R reference', () => {
  const api = load(); let n = 0, wy = 0, wv = 0;
  for (const c of cases.filter(c => c.measure === 'RTET' || c.measure === 'ZTET')) {
    let r = null; try { r = run(api, c); } catch (e) { if (e.name !== 'RangeError') throw e; }
    if (!usable(c)) { assert.equal(r, null, 'escalc gives no usable result: ' + JSON.stringify(c)); continue; }
    if (r === null) {
      // Deliberate refusals where escalc returns a boundary value: a zero cell after (no) continuity correction.
      const t = c.inputs, add = c.add ?? 0, to = c.to ?? 'only0';
      const z = [t.ai, t.bi, t.ci, t.di].some(x => x === 0);
      assert.ok(z && (add === 0 || to === 'none'), 'unexpected refusal ' + JSON.stringify(c));
      assert.ok(Math.abs(c.measure === 'RTET' ? c.yi : Math.tanh(c.yi)) === 1 || !Number.isFinite(c.yi));
      continue;
    }
    n++;
    // ZTET compared on the correlation scale (atanh magnifies the optimiser's error near |rho| = 1).
    const z = c.measure === 'ZTET', rho = z ? Math.tanh(r.yi) : r.yi, dy = Math.abs(rho - (z ? Math.tanh(c.yi) : c.yi));
    const dv = Math.abs(r.vi / c.vi - 1);
    wy = Math.max(wy, dy);
    assert.ok(dy <= 5e-5, `${c.measure} ${JSON.stringify(c.inputs)} yi ${r.yi} vs ${c.yi}`);
    if (Math.abs(rho) <= 0.9) { wv = Math.max(wv, dv); assert.ok(dv <= 5e-3, `${c.measure} ${JSON.stringify(c.inputs)} vi ${r.vi} vs ${c.vi}`); }
  }
  assert.ok(n > 80);
  let ey = 0, ev = 0;
  for (const c of cases.filter(c => c.measure === 'RTET_EXACT')) {
    const t = api._tetrachoric(c.inputs.ai, c.inputs.bi, c.inputs.ci, c.inputs.di);
    ey = Math.max(ey, Math.abs(t.rho - c.yi)); ev = Math.max(ev, Math.abs(t.vi / c.vi - 1));
    assert.ok(Math.abs(t.rho - c.yi) <= 1e-10, JSON.stringify(c));
    assert.ok(Math.abs(t.vi / c.vi - 1) <= 1e-6, JSON.stringify(c));
  }
  console.log(`RTET/ZTET vs escalc: ${n} cases, max |yi diff| ${wy.toExponential(2)}, max rel vi diff (|rho|<=0.9) ${wv.toExponential(2)}; ` +
    `vs exact MLE: yi ${ey.toExponential(2)}, vi rel ${ev.toExponential(2)}`);
});

test('bivariate normal CDF matches mvtnorm::pmvnorm to 1e-14', () => {
  const api = load();
  for (const c of cases.filter(c => c.measure === 'BVN'))
    assert.ok(Math.abs(api._bvnu(-c.inputs.h, -c.inputs.k, c.inputs.r) - c.yi) <= 1e-14, JSON.stringify(c));
});

test('2F1 helpers: closed forms at the series/quadrature boundary', () => {
  const api = load();
  // Gauss: 2F1(a,b;c;1) = Gamma(c) Gamma(c-a-b) / (Gamma(c-a) Gamma(c-b)): 2F1(1,1;2.5;1) = 3, 2F1(1/2,1/2;3/2;1) = pi/2,
  // 2F1(1/2,1/2;2;1) = 4/pi.
  assert.ok(Math.abs(api._hypOne(2.5, 0) - 3) < 1e-14);
  assert.ok(Math.abs(api._hypHalf(1.5, 0) - Math.PI / 2) < 1e-13);
  assert.ok(Math.abs(api._hypHalf(2, 0) - 4 / Math.PI) < 1e-13);
  assert.ok(Math.abs(api._hypHalf(1.5, 1e-12) - Math.PI / 2) < 1e-5);
});

test('specific refusals and warnings', () => {
  const a = load();
  assert.throws(() => a.compute('PHI', {ai: -1, bi: 2, ci: 3, di: 4}), /non-negative/);
  assert.throws(() => a.compute('PHI', {ai: 0, bi: 0, ci: 3, di: 4}), /row or column total is zero/);
  assert.throws(() => a.compute('RTET', {ai: 4, bi: 6, ci: 0, di: 10}), /boundary.*add > 0/);
  assert.throws(() => a.compute('RTET', {ai: 10, bi: 0, ci: 0, di: 10}), /zero variance/);
  assert.ok(Number.isFinite(a.compute('RTET', {ai: 4, bi: 6, ci: 0, di: 10}, {add: 0.5, to: 'only0'}).yi));
  assert.throws(() => a.compute('UCOR', {ri: 0.3, ni: 4}), /ni > 4/);
  assert.throws(() => a.compute('ZPCOR', {ti: 1, mi: 5, ni: 7}), /ni - mi - 2/);
  assert.throws(() => a.compute('PCOR', {ti: 1, mi: 6, ni: 7}), /degrees of freedom/);
  assert.throws(() => a.compute('SPCOR', {ti: 10, mi: 1, ni: 5, r2i: 0.5}), /too large/);
  assert.throws(() => a.compute('RPB', {m1i: 1, m2i: 2, sd1i: 0, sd2i: 0, n1i: 5, n2i: 5}), /pooled SD is zero/);
  assert.throws(() => a.compute('RPB', {m1i: 1, m2i: 2, sd1i: 1, sd2i: 1, n1i: 2.5, n2i: 5}), /whole numbers/);
  assert.throws(() => a.compute('PHI', {ai: 1, bi: 2, ci: 3, di: 4}, {vtype: 'UB'}), /does not accept vtype/);
  const big = a.compute('RBIS', {m1i: 100, m2i: 50, sd1i: 5, sd2i: 5, n1i: 3, n2i: 40});
  assert.ok(Math.abs(big.yi) > 1 && /exceeds 1/.test(big.notes.join(' ')));
  assert.throws(() => a.compute('ZBIS', {m1i: 100, m2i: 50, sd1i: 5, sd2i: 5, n1i: 3, n2i: 40}), /infinite/);
});

test('R call reproduces measure, inputs and options', () => {
  const a = load();
  assert.equal(a.rCall(a.compute('PHI', {ai: 1, bi: 2, ci: 3, di: 0}, {vtype: 'LS', add: 0.5})),
    'metafor::escalc(measure = "PHI", ai = 1, bi = 2, ci = 3, di = 0, add = 0.5, to = "only0", vtype = "LS")');
  assert.equal(a.rCall(a.compute('RPB', {dsmd: 0.5, n1i: 30, n2i: 30}, {source: 'd'})),
    'metafor::escalc(measure = "RPB", di = 0.5, n1i = 30, n2i = 30, vtype = "LS")');
  assert.equal(a.rCall(a.compute('SPCOR', {ti: 2.5, mi: 3, ni: 50, r2i: 0.3})),
    'metafor::escalc(measure = "SPCOR", ti = 2.5, mi = 3, ni = 50, r2i = 0.3)');
});

test('mounted within main with a single section and script tag', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const at = html.indexOf('id="corr-escalc"');
  assert.ok(at >= 0 && at < html.indexOf('</main>'));
  assert.equal((html.match(/id="corr-escalc"/g) || []).length, 1);
  assert.match(html, /<script src="correlation-escalc\.js"><\/script>/);
  assert.ok(html.indexOf('effect-size-accuracy.js') < html.indexOf('correlation-escalc.js'));
});

function domLoad() {
  const nodes = {};
  class Element {
    constructor(tag) { this.tag = tag; this.children = []; this.events = {}; this.style = {}; this.dataset = {}; this.className = ''; this.value = ''; this.disabled = false; this.validity = {badInput: false}; this._text = ''; }
    set id(id) { this._id = id; nodes[id] = this; } get id() { return this._id; }
    set textContent(s) { this._text = String(s); this.children = []; } get textContent() { return this._text + this.children.map(c => c.textContent).join(' '); }
    set innerHTML(s) {
      assert.equal(this.id, 'corr-escalc', 'Only constant panel markup may use innerHTML');
      for (const m of s.matchAll(/<(\w+)[^>]*id="([^"]+)"/g)) { const e = new Element(m[1]); e.id = m[2]; this.appendChild(e); }
      nodes['ce-to'].value = 'only0';
    }
    appendChild(c) { this.children.push(c); return c; }
    addEventListener(event, fn) { (this.events[event] ??= []).push(fn); }
    fire(event) { for (const fn of this.events[event] || []) fn(); }
  }
  const root = new Element('section'); root.id = 'corr-escalc';
  const document = {readyState: 'loading', addEventListener() {}, getElementById: id => nodes[id] || null, createElement: tag => new Element(tag)};
  const c = {window: {}, document}; vm.createContext(c);
  for (const f of ['../../shared/effect-size-accuracy.js', '../correlation-escalc.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), c);
  c.window.AlmCorrEscalc.init();
  return {api: c.window.AlmCorrEscalc, nodes, root};
}
test('UI computes, shows the R call, refuses with a reason and clears stale results', () => {
  const {api, nodes, root} = domLoad();
  assert.equal(nodes['ce-measure'].value, 'PHI');
  assert.equal(nodes['ce-add'].value, '0');
  for (const [k, v] of Object.entries({ai: '20', bi: '10', ci: '5', di: '25'})) nodes['ce-' + k].value = v;
  nodes['ce-compute'].fire('click');
  assert.ok(Math.abs(api.result.yi - 0.50709255283710997) < 1e-15);
  assert.match(nodes['ce-rcode'].textContent, /measure = "PHI"/);
  root.fire('input'); assert.equal(api.result, null); assert.equal(nodes['ce-output'].textContent, '');
  nodes['ce-measure'].value = 'UCOR'; nodes['ce-measure'].fire('change');
  assert.equal(nodes['ce-add'].disabled, true);
  nodes['ce-ri'].value = '0.3'; nodes['ce-ni'].value = '4'; nodes['ce-compute'].fire('click');
  assert.match(nodes['ce-message'].textContent, /Refused:.*ni > 4/);
  assert.equal(api.result, null);
});

// Codex blockers on db861db9: UCOR at large ni. (0.1, 1e4, UB) ran for over 12 s (the quadrature of a sharply peaked
// integrand split to depth 40 everywhere) and (0.1, 1e9, LS) returned yi = 0 (the quadrature missed the peak).
// Reference: tests/fixtures/ucor-large-n-reference.R (base-R power series; webR R 4.5). Each case runs in a child
// process with a 5 s limit so a hang fails the test instead of stalling the suite.
test('UCOR at large ni: finishes quickly and matches the R series reference', () => {
  const ref = [
    { ri: 0.1, ni: 10000, vtype: "UB", yi: 0.10000495209348621, vi: 9.8048680087139267e-05 },
    { ri: 0.1, ni: 1000000000, vtype: "LS", yi: 0.10000000004950001, vi: 9.8010000096049809e-10 },
    { ri: 0.3, ni: 5000, vtype: "UB", yi: 0.30002732211668043, vi: 0.00016573617428042309 },
    { ri: 0.1, ni: 100000, vtype: "UB", yi: 0.10000049502092699, vi: 9.8013866647352066e-06 },
    { ri: 0.1, ni: 1000000000, vtype: "UB", yi: 0.10000000004950001, vi: 9.8009991268688257e-10 },
    { ri: 0.05, ni: 2000000, vtype: "UB", yi: 0.050000012468776459, vi: 4.9750411649021609e-07 },
    { ri: -0.2, ni: 30000, vtype: "LS", yi: -0.20000320044379369, vi: 3.0720942099441289e-05 },
    { ri: 1e-9, ni: 100000, vtype: "UB", yi: 1.0000050002125089e-09, vi: 1.0000400016086819e-05 },
    { ri: 0, ni: 1000000, vtype: "LS", yi: 0, vi: 1.0000010000009999e-06 },
  ];
  const { spawnSync } = require('node:child_process');
  const script = `
    const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');
    const ctx = {window: {}, document: {readyState: 'loading', addEventListener() {}}}; vm.createContext(ctx);
    for (const f of ['../../shared/effect-size-accuracy.js', '../correlation-escalc.js'])
      vm.runInContext(fs.readFileSync(path.join(${JSON.stringify(__dirname)}, f), 'utf8'), ctx);
    const c = JSON.parse(process.argv[1]);
    const r = ctx.window.AlmCorrEscalc.compute('UCOR', {ri: c.ri, ni: c.ni}, {vtype: c.vtype});
    process.stdout.write(JSON.stringify({yi: r.yi, vi: r.vi}));`;
  for (const c of ref) {
    const t0 = Date.now();
    const out = spawnSync(process.execPath, ['-e', script, JSON.stringify(c)], {timeout: 5000, encoding: 'utf8'});
    const label = `UCOR ri=${c.ri} ni=${c.ni} ${c.vtype}`;
    assert.equal(out.error, undefined, `${label}: did not finish within 5 s`);
    assert.equal(out.status, 0, `${label}: ${out.stderr}`);
    const got = JSON.parse(out.stdout);
    assert.ok(Math.abs(got.yi - c.yi) <= 1e-12 * Math.abs(c.yi), `${label}: yi ${got.yi} vs R ${c.yi}`);
    // UB vi = yi^2 - (1 - ...) cancels about log10(1/vi) digits in both R and JS: compare at 1e-6 relative.
    const tolV = c.vtype === 'UB' ? 1e-6 : 1e-12;
    assert.ok(Math.abs(got.vi - c.vi) <= tolV * c.vi, `${label}: vi ${got.vi} vs R ${c.vi}`);
    assert.ok(Date.now() - t0 < 5000, label);
  }
});
