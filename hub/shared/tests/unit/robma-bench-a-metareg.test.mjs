// allmeta vs RoBMA 5.0.0 fault register, lane A (frequentist pages with moderators): meta-regression and gosh-metareg.
// RoBMA faults benchmarked here:
//   F1  `mods = ~ 0 + x`: the moderator is centred / standardised BEFORE the intercept is dropped, so the slope, tau2 and
//       the "intercept" are those of another model. allmeta analogue: every engine below centres or standardises the
//       moderators internally (and none offers a no-intercept model), so the reported intercept must be the effect at
//       x = 0 on the user's scale, slopes / tau2 / QE must equal the fit on the RAW design, and predictions at a typed x
//       must undo the centring.
//   F3  `~ 0 + factor`: one mean per level. Analogue: the factor panel's "Estimated average effect in each level".
//   F4  marginal means evaluated at the reference level. Analogue: the two/three-moderator plot holds the other
//       moderators at their arithmetic means; level means are offered only when the factor is the only moderator.
// Result on unmodified main: the pages do NOT show these faults on the inputs below (pinned here).
// Reference numbers: fixtures/robma-bench-a-reference.json, written by fixtures/robma-bench-a-reference.py: a direct
// numpy GLS on the uncentred design matrix (DL trace form, PM bisection, REML/ML by likelihood search); no R was
// available in the audit container. Fresh simulated data: moderator near 5 (A), calendar year (B), two moderators and
// an unbalanced 3-level factor (C), unbalanced factors with a one-study level (D), k = 4 with 2 coefficients (E).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { loadPage } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const E = require('../../../../meta-regression/estimator-panel.js');
const F = require('../../../../meta-regression/factor-panel.js');
const M = require('../../../../meta-regression/multimodel.js');
require('../../../../meta-regression/plus-engine.js');
const Plus = globalThis.AlmMetaPlus;
const { data: D, ref: R } = JSON.parse(readFileSync(new URL('./fixtures/robma-bench-a-reference.json', import.meta.url), 'utf8'));
const vi = (d) => d.se.map((s) => s * s);
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg}: page ${a}, reference ${b}`);
const closeAll = (a, b, tol, msg) => { assert.equal(a.length, b.length, msg + ' length'); a.forEach((x, i) => close(x, b[i], tol, `${msg}[${i}]`)); };
const TOL = { REML: 1e-6, ML: 1e-6, DL: 1e-9, PM: 1e-9 };

// The page's own single-moderator engine (inline script of meta-regression/index.html), driven through its Run button.
function mainPage() {
  const html = read('meta-regression/index.html');
  const main = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('function parseStudies('));
  class El { constructor() { this.value = ''; this.checked = false; this.markup = ''; this.style = {}; this.dataset = {}; this.listeners = {}; this.classList = { add() {}, remove() {}, contains() { return false; } }; }
    set innerHTML(m) { this.markup = String(m); } get innerHTML() { return this.markup; }
    addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
    dispatchEvent() { return true; } setAttribute() {} removeAttribute() {} appendChild() {} querySelector() { return null; } querySelectorAll() { return []; } click() {} }
  const els = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => [id, new El()]));
  const noop = () => {};
  const document = { readyState: 'complete', addEventListener() {}, createElement: () => new El(), body: new El(), getElementById: (id) => els.get(id) ?? null, querySelector: () => null, querySelectorAll: () => [] };
  const ctx = vm.createContext({ document, console, Math, Number, JSON, Date, Event: class { constructor(t) { this.type = t; } },
    localStorage: { getItem: () => null, setItem: noop }, Toast: { show: noop }, confirm: () => true, setTimeout, clearTimeout,
    alm: { analysisLifecycle: (fn) => fn, plotExport: noop, axisControls: noop, csvUpload: noop, resultsExport: noop,
      urlState: Object.assign(noop, { read: () => ({}), write: noop }), resetUndo: Object.assign(noop, { snapshot: noop }), tooltips: noop } });
  ctx.window = ctx; ctx.globalThis = ctx;
  for (const f of ['shared/ma-core.js', 'shared/permutest.js', 'shared/location-scale.js']) vm.runInContext(read(f), ctx, { filename: f });
  vm.runInContext(main, ctx, { filename: 'meta-regression/index.html#main', timeout: 20000 });
  return { ctx, run(text) { els.get('f-data').value = text; vm.runInContext('document.getElementById("btn-run").listeners.click[0]()', ctx, { timeout: 60000 }); },
    stats: () => els.get('stats-wrap').markup.replace(/<[^>]+>/g, '|') };
}

for (const id of ['A', 'B', 'E']) {
  test(`F1 meta-regression page (PM, adhoc), data ${id}: intercept is the effect at x = 0, slope / tau2 / QE are the raw-design fit`, () => {
    const d = D[id], ref = R[`metareg|${id}|PM|adhoc`], p = mainPage();
    p.run(d.y.map((y, i) => `S${i + 1}, ${y}, ${d.se[i]}, ${d.x[i]}`).join('\n'));
    const f = p.ctx._almLastFitted(), hk = p.ctx._almLastHK(), qe = p.ctx._almLastQE(), pi = p.ctx._almLastPI();
    close(f.tau2, ref.tau2, 1e-9, 'tau2');
    close(f.fit.b0, ref.beta[0], 1e-8, 'intercept (at x = 0)');
    close(f.fit.b1, ref.beta[1], 1e-9, 'slope');
    close(Math.sqrt(hk.varB0), ref.se[0], 1e-8, 'SE intercept');
    close(Math.sqrt(hk.varB1), ref.se[1], 1e-9, 'SE slope');
    close(qe.qE, ref.QE, 1e-9, 'QE');
    const atMean = ref.pred[1];                         // prediction at the arithmetic mean of x, labelled "at x̄" on the page
    close(pi.xbar, atMean.x, 1e-12, 'x̄'); close(pi.pred, atMean.pred, 1e-8, 'prediction at x̄'); close(pi.se, atMean.se, 1e-8, 'SE at x̄');
    assert.match(p.stats(), /β₀ \(intercept\)/);
    assert.match(p.stats(), /95% PI at x̄=/);
  });
}

test('F1 meta-regression page: shifting the moderator by a constant moves only the intercept (by slope x shift)', () => {
  const d = D.A, a = mainPage(), b = mainPage();
  a.run(d.y.map((y, i) => `S${i + 1}, ${y}, ${d.se[i]}, ${d.x[i]}`).join('\n'));
  b.run(d.y.map((y, i) => `S${i + 1}, ${y}, ${d.se[i]}, ${d.x[i] + 2000}`).join('\n'));
  const fa = a.ctx._almLastFitted(), fb = b.ctx._almLastFitted();
  close(fb.fit.b1, fa.fit.b1, 1e-9, 'slope'); close(fb.tau2, fa.tau2, 1e-9, 'tau2');
  close(fb.fit.b0, fa.fit.b0 - 2000 * fa.fit.b1, 1e-7, 'intercept');
  assert.ok(Math.abs(fa.fit.b0 - fb.fit.b0) > 100, 'the two intercepts really differ: neither is "the effect at the mean"');
});

for (const id of ['A', 'B', 'E']) for (const [method, t] of [['REML', 'z'], ['REML', 'knha'], ['ML', 'z'], ['DL', 'z']]) {
  test(`F1 estimator panel, data ${id}, ${method}/${t}: raw-scale coefficients and predictions at typed x`, () => {
    const d = D[id], ref = R[`metareg|${id}|${method}|${t}`], tol = TOL[method];
    const r = E.fit({ yi: d.y, vi: vi(d), mods: d.x.map((x) => [x]), names: ['x'], method, test: t, newmods: ref.pred.map((q) => [q.x]) });
    close(r.tau2, ref.tau2, tol, 'tau2'); closeAll(r.beta, ref.beta, 10 * tol, 'beta'); closeAll(r.coef.map((c) => c.se), ref.se, 10 * tol, 'se');
    close(r.QE, ref.QE, 1e-9, 'QE');
    r.preds.forEach((q, i) => { close(q.pred, ref.pred[i].pred, 10 * tol, `pred at x = ${ref.pred[i].x}`); close(q.se, ref.pred[i].se, 10 * tol, `se(pred) at x = ${ref.pred[i].x}`); });
    close(r.preds[0].pred, r.beta[0], 1e-9, 'prediction at x = 0 is the reported intercept');
  });
}

test('F1 estimator panel: a constant moderator and collinear moderators are refused, not fitted', () => {
  const d = D.A;
  assert.throws(() => E.fit({ yi: d.y, vi: vi(d), mods: d.x.map(() => [5]), names: ['x'], method: 'REML', test: 'z' }), /constant/);
  assert.throws(() => E.fit({ yi: d.y, vi: vi(d), mods: d.x.map((x) => [x, 2 * x + 1]), names: ['x', 'z'], method: 'REML', test: 'z' }), /linear combination/);
  const e = D.E;   // k = 4: one moderator fits (2 coefficients), two do not
  assert.throws(() => E.fit({ yi: e.y, vi: vi(e), mods: e.x.map((x, i) => [x, i * i, i]), names: ['a', 'b', 'c'], method: 'DL', test: 'z' }), /cannot fit/);
});

const colsText = (heads, d) => heads.join(',') + '\n' + d.y.map((_, i) => heads.map((h) => d[h.replace(/\[.*$/, '')][i]).join(',')).join('\n');

for (const [method, t] of [['REML', 'z'], ['DL', 'knha']]) {
  test(`F3/F1 factor panel, data C, ${method}/${t}: two numeric moderators + 3-level factor = GLS on [1, x1, x2, high, low]`, () => {
    const d = D.C, ref = R[`full|C|${method}|${t}`], tol = TOL[method];
    const res = F.analyse({ yi: d.y, vi: vi(d), x: null, columns: F.parseColumns(colsText(['x1', 'x2', 'g'], d), d.y.length), method, test: t, hypText: '' });
    assert.deepEqual(res.fit.names, ['intrcpt', 'x1', 'x2', 'ghigh', 'glow']);
    close(res.fit.tau2, ref.tau2, tol, 'tau2'); closeAll(res.fit.beta, ref.beta, 10 * tol, 'beta'); closeAll(res.fit.coef.map((c) => c.se), ref.se, 10 * tol, 'se');
    assert.equal(res.means, null, 'F4: no "level means" are offered when other moderators are in the model');
  });
  test(`F3 factor panel, data C, ${method}/${t}: one mean per level, equal to the no-intercept indicator fit`, () => {
    const d = D.C, ref = R[`cell|C|${method}|${t}`], tol = TOL[method];
    const res = F.analyse({ yi: d.y, vi: vi(d), x: null, columns: F.parseColumns(colsText(['g'], d), d.y.length), method, test: t, hypText: '' });
    assert.deepEqual(res.means.map((m) => m.level), ['ctl', 'high', 'low']);
    closeAll(res.means.map((m) => m.estimate), ref.beta, 10 * tol, 'level mean'); closeAll(res.means.map((m) => m.se), ref.se, 10 * tol, 'se(level mean)');
    close(res.fit.beta[0], ref.beta[0], 10 * tol, 'intercept = mean of the reference level');
  });
}

for (const gk of ['g2', 'g3']) for (const [method, t] of [['REML', 'z'], ['DL', 'z'], ['DL', 'knha']]) {
  test(`F3 factor panel, data D ${gk} (unbalanced${gk === 'g3' ? ', one-study level' : ''}), ${method}/${t}: level means, none forced to 0`, () => {
    const d = D.D, ref = R[`cell|D${gk}|${method}|${t}`], tol = TOL[method];
    const res = F.analyse({ yi: d.y, vi: vi(d), x: null, columns: F.parseColumns(colsText([gk], d), d.y.length), method, test: t, hypText: '' });
    assert.deepEqual(res.means.map((m) => m.level), ref.levels);
    close(res.fit.tau2, ref.tau2, tol, 'tau2');
    closeAll(res.means.map((m) => m.estimate), ref.beta, 10 * tol, 'level mean'); closeAll(res.means.map((m) => m.se), ref.se, 10 * tol, 'se(level mean)');
    closeAll(res.fit.beta, ref.treatment_beta, 10 * tol, 'treatment-coded coefficients');
    close(res.fit.QM, ref.QM, 100 * tol, 'test of the level differences');
    assert.ok(res.means.every((m) => Math.abs(m.estimate) > 0.05), 'no level mean is pinned at 0');
  });
}

test('F3 factor panel: choosing another reference level relabels the coefficients and leaves every level mean unchanged', () => {
  const d = D.D, base = F.analyse({ yi: d.y, vi: vi(d), x: null, columns: F.parseColumns(colsText(['g3'], d), d.y.length), method: 'DL', test: 'z', hypText: '' });
  const alt = F.analyse({ yi: d.y, vi: vi(d), x: null, columns: F.parseColumns(colsText(['g3[ref=B]'], d), d.y.length), method: 'DL', test: 'z', hypText: '' });
  assert.deepEqual(alt.fit.names, ['intrcpt', 'g3A', 'g3C']);
  const byLevel = (r) => Object.fromEntries(r.means.map((m) => [m.level, m.estimate]));
  for (const l of ['A', 'B', 'C']) close(byLevel(alt)[l], byLevel(base)[l], 1e-10, 'mean of level ' + l);
  close(alt.fit.tau2, base.fit.tau2, 1e-12, 'tau2');
});

test('F3 factor panel, label edge cases: number-like labels, missing words, mixed columns, case', () => {
  const k = 6, col = (head, cells) => F.parseColumns(head + '\n' + cells.join('\n'), k);
  assert.equal(col('grade', ['0', '1', '0', '1', '0', '1'])[0].type, 'numeric', 'a 0/1 column is numeric unless factor() is written');
  const f01 = col('factor(grade)', ['0', '1', '0', '1', '0', '1'])[0];
  assert.equal(f01.type, 'factor'); assert.deepEqual(f01.levels, ['0', '1']);
  assert.deepEqual(col('factor(grade)', ['10', '9', '100', '9', '10', '100'])[0].levels, ['9', '10', '100'], 'number codes are ordered by value');
  assert.throws(() => col('g', ['a', 'NA', 'a', 'b', 'b', 'a']), /missing/);
  assert.throws(() => col('g', ['a', '', 'a', 'b', 'b', 'a']), /5 data rows, but the page analysed 6/);   // an empty label is a blank line: refused, not an empty level
  assert.throws(() => col('g', ['a', '1', 'a', 'b', 'b', 'a']), /not a number but/);
  assert.throws(() => col('factor(g)', ['1', '1.0', '1', '2', '2', '2']), /same number written two ways/);
  assert.throws(() => col('g', ['a', 'a', 'a', 'a', 'a', 'a']), /same category/);
  assert.throws(() => col('g[ref=z]', ['a', 'a', 'a', 'b', 'b', 'b']), /does not occur/);
  assert.deepEqual(col('g', ['b', 'A', 'a', 'b', 'A', 'a'])[0].levels, ['A', 'a', 'b'], 'labels that differ only in case stay separate levels (as R); the table names each level');
});

test('F1 multimodel panel (standardised design), data C: every model back on the raw scale', () => {
  const d = D.C, ref = R['ml|C|x1+x2'];
  const f = M.fit(d.y, vi(d), d.x1.map((a, i) => [a, d.x2[i]]), 'ML');
  close(f.tau2, ref.tau2, 1e-6, 'tau2'); closeAll(f.b, ref.beta, 1e-5, 'beta'); closeAll(f.se, ref.se, 1e-5, 'se');
  const all = M.allSubsets({ y: d.y, v: vi(d), names: ['x1', 'x2'], cols: [d.x1, d.x2] }, { method: 'ML', crit: 'AIC' });
  const fullModel = all.models.find((m) => m.terms.length === 2);
  closeAll(fullModel.b, ref.beta, 1e-5, 'beta of the full model in the all-subsets table');
});

test('F1/F4 two-moderator ML panel with interaction, data C: coefficients on the raw scale; plot holds x2 at its arithmetic mean', () => {
  const d = D.C, ref = R['ml|C|x1*x2'];
  const r = Plus.compute({ yi: d.y, vi: vi(d), mods: d.x1.map((a, i) => [a, d.x2[i]]), names: ['x1', 'x2'], interaction: true });
  assert.equal(r.status, 'ok');
  close(r.full.tau2, ref.tau2, 1e-6, 'tau2'); closeAll(r.full.beta, ref.beta, 1e-5, 'beta'); closeAll(r.full.se, ref.se, 1e-5, 'se');
  close(r.plot.held[0], ref.plot.x2_held, 1e-12, 'x2 held at');
  close(r.plot.x[0], ref.plot.at[0].x1, 1e-12, 'x1 low'); close(r.plot.pred[0], ref.plot.at[0].pred, 1e-6, 'plot prediction (low)'); close(r.plot.se[0], ref.plot.at[0].se, 1e-5, 'plot SE (low)');
  close(r.plot.x[40], ref.plot.at[1].x1, 1e-12, 'x1 high'); close(r.plot.pred[40], ref.plot.at[1].pred, 1e-6, 'plot prediction (high)');
  assert.match(read('meta-regression/plus-ui.js'), /other moderators are held at their arithmetic means/);
});

for (const id of ['A', 'B', 'E']) {
  test(`F1 gosh-metareg (moderator centred at its weighted mean), data ${id}: slope, tau2 and the uncentred intercept`, () => {
    const d = D[id], ref = R[`metareg|${id}|DL|z`];
    const p = loadPage('gosh-metareg/index.html', { pick: (s) => /function wls/.test(s) });
    const r = p.ctx.wls(d.y.map((y, i) => ({ te: y, se: d.se[i], mod: d.x[i] })));
    close(r.tau2, ref.tau2, 1e-9, 'tau2'); close(r.b0, ref.beta[0], 1e-8, 'intercept at x = 0'); close(r.b1, ref.beta[1], 1e-9, 'slope'); close(r.seB1, ref.se[1], 1e-9, 'SE slope');
    assert.equal(p.ctx.wls(d.y.map((y, i) => ({ te: y, se: d.se[i], mod: 5 }))), null, 'a constant moderator gives no fit');
  });
}
