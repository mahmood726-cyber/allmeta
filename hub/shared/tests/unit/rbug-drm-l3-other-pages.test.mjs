// Pages other than dose-response-ma and nma-dose-response-app, checked against the fault classes of the dosresmeta 2.2.0
// register (lane l3). What is pinned here is which pages can show a dose-response result at all, and, for the two engines
// that are in the repository but wired to no control, that row order does not change their result.
// Not pinned because the code does show it (no control reaches it; listed in the lane report): the HTA engine and the
// IPD-Meta-Pro DoseResponseIPD module change with the dose unit, and DoseResponseIPD reads a blank outcome as 0.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const read = f => readFileSync(ROOT + f, 'utf8');
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg}: ${a} vs ${b}`);

test('analyse-my-data: a table with a dose column is sent to dose-response-ma and is not pooled on the page', () => {
  const A = require(ROOT + 'shared/analyse-my-data.js');
  const EX = require(ROOT + 'analyse-my-data/examples.js');
  const t = A.parseTable(EX['dose-response'].text), det = A.detect(t);
  assert.equal(det.type, 'dose-response');
  const rec = A.recommend(det, null, null, A.validate(t, det));
  assert.equal(rec.primary.page, 'dose-response-ma');
  // the page computes effects and a pooled result only for the other data types
  assert.match(read('analyse-my-data/page.js'), /if \(\["dta", "network", "dose-response"\]\.indexOf\(det\.type\) < 0\) \{\s*fx = A\.toEffects/);
});

test('HTA: the Dose-response MA control refuses (the table has no doses) and shows no result', () => {
  const src = read('HTA/src/ui/advancedUI.js');
  const body = src.slice(src.indexOf('runDoseResponseMA() {'), src.indexOf('runDoseResponseMA() {') + 1400);
  assert.match(body, /throw new Error\('the Pairwise MA data table has no doses\. Doses are never guessed from study names or row order\. No result is shown\.'\)/);
  assert.ok(!/\.doseResponse\(/.test(body), 'the control never calls the dose-response engine');
});

test('HTA engine (no control reaches it): reversed and interleaved rows give the same spline fit', () => {
  const ctx = { console, Math }; ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx; vm.createContext(ctx);
  for (const f of ['shared/upper-tail.js', 'HTA/src/engine/advancedMeta.js']) vm.runInContext(read(f), ctx, { filename: f });
  const E = vm.runInContext('new (typeof AdvancedMetaAnalysis !== "undefined" ? AdvancedMetaAnalysis : window.AdvancedMetaAnalysis)()', ctx);
  const studies = [[[0, 40, 100], [10, 60, 120], [25, 90, 150], [50, 70, 100]], [[0, 30, 90], [15, 45, 100], [40, 66, 110]], [[5, 50, 200], [20, 70, 210], [35, 80, 190], [60, 99, 205]], [[0, 22, 80], [30, 35, 85], [55, 41, 80]]];
  const rows = [];
  studies.forEach((st, i) => { const [, a0, n0] = st[0]; st.forEach(([d, a, n], j) => rows.push({ study: 'S' + i, dose: d, yi: j ? Math.log((a / (n - a)) / (a0 / (n0 - a0))) : 0, vi: j ? 1 / a + 1 / (n - a) + 1 / a0 + 1 / (n0 - a0) : 0, reference: j === 0 })); });
  for (const model of ['fixed', 'random']) {
    const base = E.doseResponse(rows, { model });
    assert.ok(base.coefficients.length >= 2 && base.coefficients.every(c => Number.isFinite(c.estimate)));
    const inter = rows.map((r, i) => [r, (i * 7) % rows.length]).sort((a, b) => a[1] - b[1]).map(x => x[0]);
    for (const [name, other] of [['reversed', rows.slice().reverse()], ['interleaved', inter]]) {
      const r = E.doseResponse(other, { model });
      base.coefficients.forEach((c, i) => close(r.coefficients[i].estimate, c.estimate, 1e-9, `${model} ${name} coefficient ${i}`));
      close(r.tau2, base.tau2, 1e-9, `${model} ${name} tau2`);
    }
  }
});

test('Pairwiseai and Truthcert1: the "dose" column of the meta-regression demo is never read; the moderator is year only (no dose-response fit)', () => {
  for (const f of ['Pairwiseai/app.js', 'Truthcert1/app.min.js']) { // Truthcert1 ships the built file only
    const src = read(f);
    const at = src.indexOf('function runMetaRegression');
    assert.ok(at > 0, f);
    const body = src.slice(at, src.indexOf('function ', at + 10));
    assert.ok(body.length > 500, f);
    assert.match(body, /e\.studies\.map\(e => e\.year \|\| null\)|e\.studies\.map\(e=>e\.year\|\|null\)/, f + ': moderator is year');
    assert.ok(!/\.dose\b/.test(body), f + ': runMetaRegression does not read dose');
  }
});

test('IPD-Meta-Pro built page: the "Dose-Response MA" button opens the spline-interaction analysis; no aggregate dose-response routine is in the page', () => {
  const html = read('IPD-Meta-Pro/ipd-meta-pro.html');
  assert.ok(!/function runDoseResponseMetaAnalysis\s*\(/.test(html), 'moving-window routine is not in the built page');
  assert.ok(!/function runDoseResponseMA\s*\(/.test(html), 'aggregate routine is not in the built page');
  assert.match(html, /window\.runDoseResponseMetaAnalysis = function\(\) \{ return runBeyond\('nonlinearSplineInteractionIPDMA', 'Dose-response meta-analysis'\); \};/);
  assert.match(html, /window\.runDoseResponseMA = function\(\) \{ return window\.runDoseResponseMetaAnalysis\(\); \};/);
});

test('IPD-Meta-Pro DoseResponseIPD (no control reaches it): reversed rows give the same models, AIC differences and reference effects', () => {
  const D = ROOT + 'IPD-Meta-Pro/dev/modules/';
  const ctx = { console, Math, Number, Date, JSON, Array, Object, String, Boolean, RegExp, parseFloat, parseInt, isFinite, isNaN, Infinity, NaN, APP: { config: { confLevel: 0.95 } }, document: { createElement() { return {}; }, getElementById() { return null; } } };
  ctx.window = ctx; vm.createContext(ctx);
  for (const f of ['02_06_stats.js', '02_07_confidence-utils.js', '02_29_dose-response-ipd.js']) vm.runInContext(readFileSync(D + f, 'utf8'), ctx);
  const F = vm.runInContext('DoseResponseIPD', ctx);
  let s = 11; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const base = []; for (const st of ['A', 'B', 'C', 'D']) for (const d of [0, 10, 20, 40, 80, 160]) for (let i = 0; i < 8; i++) base.push({ study: st, dose: d, y: 2 + 6 * d / (30 + d) + (rnd() - 0.5) });
  const a = F.fitIPDDoseResponse(base, 'dose', 'y', 'study', {}), b = F.fitIPDDoseResponse(base.slice().reverse(), 'dose', 'y', 'study', {});
  assert.ok(!a.error && a.models.length >= 3);
  assert.equal(b.bestModel.name, a.bestModel.name);
  a.models.forEach((m, i) => { assert.equal(b.models[i].type, m.type); close(b.models[i].deltaAIC, m.deltaAIC, 1e-8, m.type + ' deltaAIC'); });
  a.referenceEffects.forEach((e, i) => { if (e.effect != null) close(b.referenceEffects[i].effect, e.effect, 1e-8, 'effect at dose ' + e.dose); });
});
