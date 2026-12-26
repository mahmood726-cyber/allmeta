'use strict';
// node --test km-reconstructor/tests/b5_two_arm.test.cjs
// B5 R gap (allmeta#762): IPDfromKM's survreport(ipd1, ipd2, arms = 2) compares two reconstructed arms (coxph log HR
// and SE, Efron ties, and its score test printed as "Logrank test p-value"); the page reconstructed one arm at a time
// and compared nothing, so the hazard ratio -- the number a meta-analysis needs -- had to be computed outside it. The
// page now stores two reconstructions and reports the Cox HR (95% CI, log HR, SE, Wald p), the coxph score test and
// the survdiff log-rank test. Reference: fixtures/b5-two-arm.R (IPDfromKM's own Radiationdata example, 25 simulated
// trials, and IPD cases with heavy ties, times 1e-10 apart that survival's timefix merges, and an arm with no events).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PAGE = path.join(__dirname, '..', 'index.html');
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'b5-two-arm.json'), 'utf8'));
function load() {
  const html = fs.readFileSync(PAGE, 'utf8');
  const ids = new Set([...html.matchAll(/\bid\s*=\s*"([^"]+)"/g)].map(m => m[1]));
  const els = new Map();
  const el = (id) => ({ id, value: '', innerHTML: '', textContent: '', style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, setAttribute() {}, getAttribute() { return null; },
    appendChild() {}, closest() { return null; }, nextElementSibling: null, querySelector() { return null; }, querySelectorAll() { return []; } });
  const document = { readyState: 'complete', body: el('body'), addEventListener() {}, createElement: el,
    querySelector() { return null; }, querySelectorAll() { return []; },
    getElementById(id) { if (!ids.has(id)) return null; if (!els.has(id)) els.set(id, el(id)); return els.get(id); } };
  const sb = { document, console, Math, JSON, Number, String, Array, Object, Set, Map, isFinite, parseFloat, parseInt,
    setTimeout() { return 0; }, navigator: {}, localStorage: { getItem() { return null; }, setItem() {} } };
  sb.window = sb; sb.globalThis = sb;
  const ctx = vm.createContext(sb);
  const re = /<script([^>]*)>([\s\S]*?)<\/script>/gi; let m;
  while ((m = re.exec(html))) {
    const src = (m[1].match(/\bsrc\s*=\s*"([^"]+)"/i) || [])[1];
    if (src && src.startsWith('../hub/')) continue;          // UI-only helpers
    vm.runInContext(src ? fs.readFileSync(path.resolve(path.dirname(PAGE), src), 'utf8') : m[2], ctx);
  }
  return { ctx, document };
}

const close = (a, b, what, tol = 1e-9) => {
  if (b == null) { assert.ok(a == null || !Number.isFinite(a), `${what}: page ${a}, R NA`); return; }
  assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1e-12, Math.abs(b)), `${what}: page ${a} vs R ${b}`);
};
function checkStats(r, c) {
  assert.strictEqual(r.n_arm1, c.n1); assert.strictEqual(r.n_arm2, c.n2);
  close(r.log_hr, c.beta, 'log HR'); close(r.se_log_hr, c.se, 'SE'); close(r.hr, c.hr, 'HR');
  close(r.hr_ci_lower, c.lo, 'HR 95% CI lower'); close(r.hr_ci_upper, c.hi, 'HR 95% CI upper'); close(r.wald_p, c.wald_p, 'Wald p');
  close(r.score_chisq, c.score_chisq, 'score chi-square'); close(r.score_p, c.score_p, 'score p');
  close(r.logrank_chisq, c.lr_chisq, 'survdiff chi-square'); close(r.logrank_p, c.lr_p, 'survdiff p');
  r.observed.forEach((o, i) => assert.strictEqual(o, c.lr_obs[i], 'observed arm ' + (i + 1)));
  r.expected.forEach((e, i) => close(e, c.lr_exp[i], 'expected arm ' + (i + 1)));
}
function reconstructArm(ctx, document, a, k) {
  document.getElementById('curve').value = a.curve_txt;
  document.getElementById('risk').value = a.risk_txt;
  document.getElementById('surv-scale').value = String(a.maxy);
  vm.runInContext('run()', ctx);
  const last = vm.runInContext('_lastKM', ctx);
  assert.ok(last && !last.refused, 'arm ' + (k + 1) + ' refused: ' + (last && last.error));
  vm.runInContext('setArm(' + k + ')', ctx);
}

for (const c of FIX.pairs) {
  test('two reconstructed arms compared as IPDfromKM survreport + coxph + survdiff: ' + c.id, () => {
    const { ctx, document } = load();
    reconstructArm(ctx, document, c.arm1, 0);
    reconstructArm(ctx, document, c.arm2, 1);
    const r = vm.runInContext('window.__almKmCompare', ctx);
    assert.ok(r, 'no two-arm comparison');
    checkStats(r, c);
    const shown = String(document.getElementById('cmp-out').textContent);
    assert.ok(shown.includes(c.hr.toFixed(3)) && shown.includes(c.lo.toFixed(3)) && shown.includes(c.hi.toFixed(3)), 'shown: ' + shown);
    assert.ok(vm.runInContext('window.__almLastKM().two_arm', ctx), 'results export has no two_arm block');
  });
}

for (const c of FIX.ipds) {
  test('two-arm statistics on IPD equal coxph + survdiff: ' + c.id, () => {
    const { ctx } = load();
    ctx.__a = c.arm1.time.map((t, i) => ({ time: t, event: c.arm1.status[i] }));
    ctx.__b = c.arm2.time.map((t, i) => ({ time: t, event: c.arm2.status[i] }));
    vm.runInContext('CMP.arms = [{ ipd: __a, events: 0, median: NaN, method: "test" }, { ipd: __b, events: 0, median: NaN, method: "test" }]; renderCompare();', ctx);
    const r = vm.runInContext('window.__almKmCompare', ctx);
    checkStats(r, c);
    if (c.beta == null) assert.match(String(ctx.document.getElementById('cmp-out').textContent), /not estimable/);
  });
}

test('a refused reconstruction cannot be stored as an arm, and Clear removes the comparison', () => {
  const { ctx, document } = load();
  const c = FIX.pairs[0];
  reconstructArm(ctx, document, c.arm1, 0);
  reconstructArm(ctx, document, c.arm2, 1);
  assert.ok(vm.runInContext('window.__almKmCompare', ctx));
  document.getElementById('risk').value = '0, -1';
  vm.runInContext('run()', ctx);
  vm.runInContext('setArm(1)', ctx);
  assert.match(String(document.getElementById('cmp-out').textContent), /No current reconstruction/);
  assert.ok(vm.runInContext('window.__almKmCompare', ctx), 'the stored arms are unchanged by a refused attempt');
  vm.runInContext('clearArms()', ctx);
  assert.strictEqual(vm.runInContext('window.__almKmCompare', ctx), null);
  assert.strictEqual(String(document.getElementById('cmp-out').textContent), '');
});

test('Codex #762/#826/#830: complete separation with events in both arms is not estimable (coxph warns the coefficient may be infinite)', () => {
  const { ctx } = load();
  // Arm 1 dies out (times 1-4) before any arm-2 death (10-14): the partial likelihood rises without bound
  // as log HR -> -inf. The Newton loop stopped at log HR -21.7 with SE 29433 and reported it as estimable.
  ctx.__a = [1, 2, 3, 4].map(t => ({ time: t, event: 1 }));
  ctx.__b = [10, 11, 12, 14].map(t => ({ time: t, event: 1 }));
  vm.runInContext('CMP.arms = [{ ipd: __a, events: 4, median: NaN, method: "test" }, { ipd: __b, events: 4, median: NaN, method: "test" }]; renderCompare();', ctx);
  const r = vm.runInContext('window.__almKmCompare', ctx);
  assert.strictEqual(r.estimable, false);
  assert.strictEqual(r.log_hr, null); assert.strictEqual(r.se_log_hr, null);
  assert.ok(Number.isFinite(r.logrank_chisq) && Number.isFinite(r.score_chisq), 'the tests that exist are still reported');
  assert.match(String(ctx.document.getElementById('cmp-out').textContent), /not estimable: the arms' events do not overlap in time/);
  // the mirror image (arm 2 dies first) is separation towards +inf
  const C = vm.runInContext('AlmKmCompare', ctx);
  const rows = [10, 11, 12, 14].map(t => ({ time: t, event: 1, x: 0 })).concat([1, 2, 3, 4].map(t => ({ time: t, event: 1, x: 1 })));
  const c = C.cox(rows); assert.strictEqual(c.estimable, false); assert.strictEqual(c.separation, '+inf');
  // overlapping event times stay estimable
  const o = C.cox([1, 5, 9].map(t => ({ time: t, event: 1, x: 0 })).concat([2, 6, 10].map(t => ({ time: t, event: 1, x: 1 }))));
  assert.strictEqual(o.estimable, true);
});

test('times whose sum overflows are not merged into one (Codex #762, #826)', () => {
  const C = load().ctx.AlmKmCompare, arm = ts => ts.map(time => ({ time, event: 1 }));
  for (const scale of [1, 1e306]) {
    const r = C.compare(arm([30, 90].map(t => t * scale)), arm([60, 120].map(t => t * scale)));
    const txt = JSON.stringify(r);
    assert.ok(Math.abs(r.cox.hr - (Math.sqrt(17) - 1) / 8) < 1e-9, scale + ': ' + txt);
  }
});
