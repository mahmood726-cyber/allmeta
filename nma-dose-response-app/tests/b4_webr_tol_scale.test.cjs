'use strict';
// [B4] The in-page "WebR: Verify with R metafor" card compares the page's DL pool with metafor's. Its tolerance,
// webrTol(), had an ABSOLUTE floor: max(|R| * 1e-4, 1e-6) (capped at half a displayed decimal, 5e-7 for d = 6).
// With effects and SEs in a small unit (x1e-5) every compared value is below 5e-7, so the cap itself became the
// tolerance and ANY page value passed: a page tau2 of 0 (R 1.9e-11) or a pooled effect 0.1% off was ticked.
// The floor is now 1e-6 in the quantity's own unit (R's SE; SE^2 for tau2; 1 for I2 and Q), capped at 1, so the
// check is relative at small units and never looser than before.
// R reference: tests/fixtures/b4-dose-response-webr-tol-reference.{R,json} (metafor rma DL at x1 and x1e-5).
// Run: node --test nma-dose-response-app/tests/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadPage } = require('./p61_page.cjs');
const PAGE = path.resolve(__dirname, '..');
const REF = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', '..', 'tests', 'fixtures', 'b4-dose-response-webr-tol-reference.json'), 'utf8'));
const html = fs.readFileSync(path.join(PAGE, 'index.html'), 'utf8');
function grab(name) {
  const i = html.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('function ' + name + ' not found');
  let depth = 0;
  for (let k = html.indexOf('{', i); k < html.length; k++) { if (html[k] === '{') depth++; else if (html[k] === '}' && --depth === 0) return html.slice(i, k + 1); }
  throw new Error('unbalanced ' + name);
}
const card = vm.createContext({ Math, isFinite, Number, String });
vm.runInContext(['esc', 'fmtNum', 'webrTol', 'buildComparisonTable', 'checkMatch'].map(grab).join('\n'), card);
let pagePromise = null;
const page = () => (pagePromise ||= loadPage(PAGE));
const appDL = async (s) => (await page()).ctx.DLEstimator.calculate(REF.yi.map(v => v * s), REF.se.map(v => v * s));
const ticks = (r, a) => {
  const t = card.buildComparisonTable(r, a);
  return [...t.matchAll(/<tr style="border-bottom[^>]*>([\s\S]*?)<\/tr>/g)].map(m => m[1]).filter(row => /&#x2713;/.test(row)).length;
};
const plant = (a, f) => { const b = JSON.parse(JSON.stringify(a)); f(b); return b; };

for (const cs of REF.cases) {
  test(`x${cs.s}: the page DL pool agrees with metafor and the card says so (no false alarm)`, async () => {
    const a = await appDL(cs.s);
    // CI bounds: the page's getCriticalZ(0.95) differs from qnorm(0.975) in the 8th digit (CI ~1.5e-8 relative)
    for (const [k, v, tol] of [['effect', a.effect, 1e-9], ['se', a.se, 1e-9], ['tau2', a.tau2, 1e-9], ['I2', a.I2, 1e-9], ['Q', a.Q, 1e-9], ['ci_lb', a.ci.lower, 1e-7], ['ci_ub', a.ci.upper, 1e-7]]) {
      assert.ok(Math.abs(v - cs[k]) <= tol * Math.abs(cs[k]), `${k}: page ${v} vs metafor ${cs[k]}`);
    }
    assert.strictEqual(card.checkMatch(cs, a), true);
    assert.strictEqual(ticks(cs, a), 7, 'all 7 compared rows ticked');
  });
}

// mutation tests: plant a wrong page value; the card must refuse it at the small unit as it does at x1
const PLANTS = [
  ['tau2 = 0 (heterogeneity lost)', a => { a.tau2 = 0; }],
  ['pooled effect +0.1%', a => { a.effect *= 1.001; }],
  ['SE +0.1%', a => { a.se *= 1.001; }],
  ['CI lower bound +0.1%', a => { a.ci.lower *= 1.001; }]
];
for (const cs of REF.cases) for (const [name, f] of PLANTS) {
  test(`x${cs.s}: planted error "${name}" is caught (checkMatch false, a row loses its tick)`, async () => {
    const bad = plant(await appDL(cs.s), f);
    assert.strictEqual(card.checkMatch(cs, bad), false, `checkMatch accepted the planted error at x${cs.s}`);
    assert.ok(ticks(cs, bad) < 7, `the card still ticked every row at x${cs.s}`);
  });
}

test('never looser than the former max(|R| * 1e-4, 1e-6) rule, and identical when the unit is >= 1', () => {
  const old = (r, d) => Math.min(0.5 * Math.pow(10, -d), Math.max(Math.abs(r) * 1e-4, 1e-6));
  let n = 0;
  for (const r of [0, 1e-14, 3e-9, 2e-6, 0.004, 0.37, 5, 812]) for (const se of [1e-9, 1e-4, 0.15, 1, 3.2, NaN]) for (const d of [2, 4, 6]) for (const p of [0, 1, 2]) {
    const t = card.webrTol(r, d, { se }, p);
    assert.ok(t > 0, `tolerance must stay positive (r ${r}, se ${se}, p ${p})`);
    assert.ok(t <= old(r, d), `looser than before: r ${r}, se ${se}, d ${d}, p ${p}: ${t} > ${old(r, d)}`);
    if (!(se < 1) || p === 0) assert.strictEqual(t, old(r, d), `changed at unit >= 1: r ${r}, se ${se}, d ${d}, p ${p}`);
    n++;
  }
  assert.strictEqual(n, 8 * 6 * 3 * 3);
});
