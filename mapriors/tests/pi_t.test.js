// node mapriors/tests/pi_t.test.js [page]
// Requirement (mapriors/PI_FIX_PROTOCOL.md): the R-check panel's prediction interval of the page's REML pool is
// mu +/- qt(1 - (1 - level)/2, k - 1) * sqrt(tau2 + SE^2), undefined for k < 2, and the R code the panel runs asks
// metafor for the same interval (rma(..., test = "t")). Reference: tests/fixtures/pi_oracle.json, written by
// tests/pi_oracle.R (metafor predict(rma(method = "REML", test = "t"))). Node only, no R: webR is replaced by a
// shim that returns the fixture's R output line for the case, and records the R code the panel sent.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
const FX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'pi_oracle.json'), 'utf8'));
const TOL_PURE = 1e-8, TOL_PANEL = 5e-6;

function makeStub() {
  const fn = function () { return makeStub(); };
  return new Proxy(fn, { get(_t, p) {
    if (p === 'value') return ''; if (p === 'textContent' || p === 'innerHTML') return ''; if (p === 'checked') return false;
    if (p === 'length') return 0; if (p === 'style') return new Proxy({}, { get: () => '', set: () => true });
    if (p === 'classList') return { add() {}, remove() {}, toggle() {}, contains() { return false; } };
    if (p === 'dataset') return {}; if (p === Symbol.toPrimitive) return () => ''; if (p === 'then') return undefined;
    return makeStub(); }, set() { return true; }, apply() { return makeStub(); } });
}
function load(values, rOutput) {
  const els = new Map();
  const el = id => { if (!els.has(id)) { const o = { value: values[id] ?? '', textContent: '', innerHTML: '', style: {}, disabled: false };
    els.set(id, new Proxy(o, { get(t, p) { return p in t ? t[p] : makeStub()[p]; }, set(t, p, v) { t[p] = v; return true; } })); } return els.get(id); };
  const alerts = [];
  const sandbox = { document: { getElementById: el, querySelector: () => makeStub(), querySelectorAll: () => [], createElement: () => makeStub(),
      createElementNS: () => makeStub(), addEventListener() {}, removeEventListener() {}, body: makeStub(), documentElement: makeStub(), head: makeStub(), scripts: [] },
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: () => 0,
    alert: m => alerts.push(m), console, Math, JSON, Date, parseInt, parseFloat, isFinite, isNaN, Array, Object, Number, String, Boolean,
    Infinity, NaN, undefined, Proxy, Symbol, Promise, Error, Map, Set, URL, TextEncoder, crypto: require('crypto').webcrypto, Blob: function () {} };
  sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.navigator = { userAgent: 'node' }; sandbox.location = { href: '' };
  vm.createContext(sandbox);
  const html = fs.readFileSync(page, 'utf8');
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (/\bsrc\s*=/i.test(m[1])) continue;
    vm.runInContext(m[2].replace(/^(renderHeader|autoLoadDemo)\(\);[ \t]*\r?$/gm, '//$&'), sandbox);
  }
  const rcode = [];
  // webR 0.4.4 API surface the page uses: `await new webR.Shelter()`, captureR -> {output: [{type, data}]}.
  sandbox.__fakeWebR = { async init() {}, async installPackages() {}, Shelter: function () { return {
    async captureR(code) { rcode.push(code); if (!/library\(metafor\)/.test(code)) return { output: [] };
      return { output: [{ type: 'stderr', data: 'Loading required package: metadat' }, { type: 'stdout', data: rOutput }] }; },
    async purge() {} }; } };
  vm.runInContext('webrInstance = __fakeWebR;', sandbox);
  return { sandbox, el, alerts, rcode, run: s => vm.runInContext(s, sandbox) };
}
function table(html) { const out = {};
  for (const m of html.matchAll(/<tr>\s*<td[^>]*>([^<]*)<\/td>\s*<td[^>]*>([^<]*)<\/td>\s*<td[^>]*>([^<]*)<\/td>\s*<td[^>]*>[^<]*<\/td>\s*<td[^>]*>([^<]*)<\/td>/g))
    out[m[1]] = { js: Number(m[2]), r: Number(m[3]), match: m[4].trim() === 'YES' }; return out; }

let passed = 0, total = 0; const failures = [];
async function test(name, f) { total++; try { await f(); passed++; console.log('PASS ' + name); } catch (e) { failures.push(name); console.log('FAIL ' + name + ': ' + e.message); } }

async function panel(id, mode) {
  const c = FX.cases[id];
  const app = load({ endpointType: c.type, engineMode: mode, wSlider: '20', confLevel: String(c.level) }, c.panel_output);
  app.sandbox.__data = c.studies; app.run('studies = __data; runMAP();');
  assert.ok(app.run('!!mapResult'), 'mapResult not derived; alerts: ' + app.alerts.join(' | '));
  await app.run('runWebRValidation()');
  const html = app.el('webrResults').innerHTML, rows = table(html);
  const lo = Object.entries(rows).find(([k]) => /pred/i.test(k) && /lower/i.test(k));
  const hi = Object.entries(rows).find(([k]) => /pred/i.test(k) && /upper/i.test(k));
  const ref = app.run((c.type === 'binary' ? 'deriveMAPBinary' : 'deriveMAPContinuous') + '(mapResult.w, mapResult.confLevel)');
  return { c, app, html, rows, lo, hi, ref, badge: app.el('webrBadge').textContent };
}

(async () => {
  console.log(`fixture: ${FX.meta.R}, metafor ${FX.meta.metafor}; page ${page}`);
  // Part A: the pure computation, fed R's own mu, SE and tau2 (12 checks), and the k < 2 refusal (1 check).
  for (const [id, c] of Object.entries(FX.cases)) {
    for (const side of ['lower', 'upper']) {
      await test(`A ${id} (k=${c.k}, level ${c.level}) ${side} bound = R pi.${side === 'lower' ? 'lb' : 'ub'} within ${TOL_PURE}`, () => {
        const app = load({}, '');
        assert.strictEqual(app.run('typeof freqPredictionInterval'), 'function', 'the page has no freqPredictionInterval(mu, se, tau2, k, level)');
        const pi = app.run(`freqPredictionInterval(${c.mu}, ${c.se}, ${c.tau2}, ${c.k}, ${c.level})`);
        const js = side === 'lower' ? pi.lower : pi.upper, r = side === 'lower' ? c.pi_lb : c.pi_ub;
        assert.ok(Math.abs(js - r) <= TOL_PURE, `JS ${js} vs R ${r} (diff ${Math.abs(js - r)})`);
      });
    }
  }
  await test('A k = 1: no interval (null), not a number', () => {
    const app = load({}, '');
    assert.strictEqual(app.run('typeof freqPredictionInterval'), 'function', 'the page has no freqPredictionInterval');
    assert.strictEqual(app.run('freqPredictionInterval(0.1, 0.2, 0, 1, 0.95)'), null);
  });
  await test('A extreme scales: se * se neither underflows nor overflows', () => {
    const app = load({}, '');
    for (const s of [1e-200, 1e200]) {
      const pi = app.run(`freqPredictionInterval(0, ${s}, 0, 10, 0.95)`);
      assert.ok(pi && Math.abs(pi.upper / s - 2.2621571627409915) < 1e-9 && pi.lower === -pi.upper, JSON.stringify(pi));
    }
    assert.strictEqual(app.run('freqPredictionInterval(0, 1e308, 0, 2, 0.95)'), null);
  });
  // Part B: end to end through the panel (5 cases x 4 checks).
  const modes = { bcg_ctrl: 'model', crohns_demo: 'model', crohns_k2: 'quick', tau0: 'quick', hetero90: 'quick' };
  for (const [id, mode] of Object.entries(modes)) {
    const sp = panel(id, mode); sp.catch(() => {});
    await test(`B ${id} (${mode} mode): panel's JS prediction lower bound = R t-based pi.lb within ${TOL_PANEL}`, async () => {
      const s = await sp; assert.ok(s.lo, 'no prediction lower row in ' + JSON.stringify(Object.keys(s.rows)));
      assert.ok(Math.abs(s.lo[1].js - s.c.pi_lb) <= TOL_PANEL, `JS shown ${s.lo[1].js} vs R (t) ${s.c.pi_lb}; R (z) would be ${s.c.pi_lb_z}`); });
    await test(`B ${id} (${mode} mode): panel's JS prediction upper bound = R t-based pi.ub within ${TOL_PANEL}`, async () => {
      const s = await sp; assert.ok(s.hi, 'no prediction upper row');
      assert.ok(Math.abs(s.hi[1].js - s.c.pi_ub) <= TOL_PANEL, `JS shown ${s.hi[1].js} vs R (t) ${s.c.pi_ub}; R (z) would be ${s.c.pi_ub_z}`); });
    await test(`B ${id} (${mode} mode): badge ALL MATCH against the t-based R output`, async () => {
      const s = await sp; assert.strictEqual(s.badge, 'ALL MATCH', 'badge ' + s.badge); });
    await test(`B ${id} (${mode} mode): the R code the panel runs requests test="t" for the prediction`, async () => {
      const s = await sp; const code = s.app.rcode.find(x => /library\(metafor\)/.test(x)) ?? '';
      assert.ok(/predict\(\s*res_t\b/.test(code) && /res_t\s*<-\s*rma\([^)]*method\s*=\s*"REML"[^)]*test\s*=\s*"t"/.test(code),
        'R code does not predict from a REML fit with test="t":\n' + code.split('\n').filter(l => /rma|predict/.test(l)).join('\n')); });
  }
  // Part C: tau2 = 0 must not reduce the prediction interval to the confidence interval (1 check).
  await test('C tau0: tau2 = 0 and the panel\'s prediction interval is wider than the z CI of mu by qt(k-1)/qz', async () => {
    const s = await panel('tau0', 'quick');
    assert.ok(s.c.tau2 === 0 && s.ref.tau2 === 0, 'precondition: tau2 = 0 in R and page');
    const z = s.c.qz, ciLo = s.ref.mu - z * s.ref.se_mu, ciHi = s.ref.mu + z * s.ref.se_mu;
    assert.ok(s.lo && s.hi, 'no prediction rows');
    assert.ok(Math.abs(s.lo[1].js - ciLo) > 1e-3 || Math.abs(s.hi[1].js - ciHi) > 1e-3,
      `prediction interval [${s.lo[1].js}, ${s.hi[1].js}] equals the confidence interval [${ciLo.toFixed(6)}, ${ciHi.toFixed(6)}]`);
    const ratio = (s.hi[1].js - s.lo[1].js) / (ciHi - ciLo);
    assert.ok(Math.abs(ratio - s.c.qt / s.c.qz) < 1e-5, `width ratio ${ratio} vs qt/qz ${s.c.qt / s.c.qz}`);
  });
  console.log(`${passed}/${total} PASS`);
  if (failures.length) console.log('FAILED: ' + failures.join(' ; '));
  process.exitCode = passed === total ? 0 : 1;
})();
