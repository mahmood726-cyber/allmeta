// Test bench: faults registered for R package meta 9.0-0 (register rows 15, 24, 28, 37, 68, 69, 102), run against
// multilevel-ma (the page's REML fit and its CHE panel). Pins that the page does not show these faults on the tested
// inputs:
//   rows 68, 69  when the only study with several rows loses one of them (unusable effect, or the row is deleted),
//                the page still fits and says that the split of the variance is not identified
//                (meta stops with "Argument 'object' must be an object of class rma.mv");
//   row 37       Q_E and the two variance components come from the same clustered model (metafor rma.mv);
//   row 28       the prediction interval does not depend on the order of the rows;
//   rows 15, 24, 102  the page offers no null value, no Kenward-Roger and no preset tau for this model, so nothing is
//                reported that was not computed: its labels are pinned ("z", "t on J - 1 cluster df").
// Reference: fixtures/meta-bench-D-heterogeneity-three-level.json, made by meta-bench-D-heterogeneity-three-level.R:
// metafor 4.8-0 rma.mv(yi, vi, random = ~ 1 | cluster / row, control = list(reltol = 1e-14)) and predict() on 31 data
// sets (the register data, reversed, with a row left out, all-singleton sets, 25 random sets).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const F = JSON.parse(read('hub/shared/tests/fixtures/meta-bench-D-heterogeneity-three-level.json'));
const CHE = require('../../../../multilevel-ma/che-engine.js');
const html = read('multilevel-ma/index.html');
const main = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('function drawForest('));

class El {
  constructor() { this.attrs = {}; this.hidden = false; this.textContent = ''; this.value = ''; this.markup = ''; }
  set innerHTML(m) { this.markup = m; } get innerHTML() { return this.markup; }
  setAttribute(k, v) { this.attrs[k] = String(v); } removeAttribute(k) { delete this.attrs[k]; }
  addEventListener() {} querySelectorAll() { return []; } appendChild() {}
}
// the page's own script in a stub document (as b2-multilevel-ma.test.mjs)
function page(src) {
  const els = new Map([...html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)].map(([tag, id]) => { const e = new El(); e.hidden = /\bhidden\b/.test(tag); return [id, e]; }));
  els.get('src').value = src;
  const document = { head: new El(), createElement: () => new El(), getElementById: (id) => els.get(id) ?? null, querySelector: (s) => els.get(s.slice(1)) ?? null, querySelectorAll: () => [] };
  const noop = () => {};
  const ctx = vm.createContext({ document, console, alm: { analysisLifecycle: (fn) => fn, csvUpload: noop, resultsExport: noop, plotExport: noop, axisControls: noop,
    urlState: Object.assign(noop, { read: () => ({}), write: noop }), resetUndo: noop, tooltips: noop } });
  ctx.window = ctx;
  for (const f of ['shared/stats-qt.js', 'shared/ma-core.js', 'shared/multilevel-reml.js']) vm.runInContext(read(f), ctx, { filename: f });
  vm.runInContext(main, ctx, { filename: 'multilevel-ma/index.html' });
  const r = ctx._almLastMlma();
  return { results: r && JSON.parse(JSON.stringify(r)), message: els.get('parse-msg').textContent, summary: els.get('summary').innerHTML };
}
const text = (c, skip = -1) => c.y.map((y, i) => `S${c.cl[i]}, ${y}, ${c.se[i]}`).filter((_, i) => i !== skip).join('\n');
const near = (a, b, what, tol = 1e-6) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a} vs R ${b}`);
function compare(r, c, tag) {
  near(r.mu, c.mu, tag + ' estimate'); near(r.seMu, c.semu, tag + ' SE'); near(r.ci_lb_z, c.lo, tag + ' lower'); near(r.ci_ub_z, c.hi, tag + ' upper');
  near(r.pi_lb_z, c.pilo, tag + ' PI lower'); near(r.pi_ub_z, c.pihi, tag + ' PI upper');
  near(r.QE, c.QE, tag + ' QE', 1e-9); assert.ok(Math.abs(r.QE_p - c.QEp) <= 1e-9, tag + ' QE p');
  near(r.sigma2_between + r.sigma2_within, c.s2b + c.s2w, tag + ' total variance');
  assert.ok(r.logLik >= c.ll - 1e-8, `${tag}: page log-likelihood ${r.logLik} is not below R's ${c.ll}`);
  if (r.variance_split_identified) { near(r.sigma2_between, c.s2b, tag + ' between'); near(r.sigma2_within, c.s2w, tag + ' within'); }
}

test('meta 8.3-0 shows rows 24, 68, 69 and 102 on the register data (for the record)', () => {
  const m = F.meta83;
  assert.equal(F.provenance.meta, '8.3.0');
  assert.match(m.row69_missing, /rma\.mv/); assert.match(m.row68_exclude, /rma\.mv/);
  assert.deepEqual(m.row24_kr, m.row24_classic, 'Kenward-Roger requested, classic returned');
  assert.equal(m.row102_se[0], m.row102_se[1], 'tau.preset 0.1 and 2 give the same SE');
});

test('rows 37, 28: 31 data sets against metafor rma.mv (estimate, SE, CI, prediction interval, Q_E, variance components)', () => {
  const names = Object.keys(F.cases);
  assert.equal(names.length, 31);
  for (const name of names) {
    const c = F.cases[name], p = page(text(c));
    assert.ok(p.results, `${name}: fitted (${p.message})`);
    assert.equal(p.results.k, c.y.length); assert.equal(p.results.J, new Set(c.cl).size);
    compare(p.results, c, name);
    assert.equal(p.results.variance_split_identified, new Set(c.cl).size < c.y.length, name + ': split flagged when every study has one row');
  }
  // row 28: reversing the rows changes nothing
  const a = page(text(F.cases.register)).results, b = page(text(F.cases.rev)).results;
  for (const k of ['mu', 'seMu', 'pi_lb_z', 'pi_ub_z', 'pi_lb_t', 'pi_ub_t', 'sigma2_between', 'sigma2_within']) near(b[k], a[k], 'row order: ' + k, 1e-7);
});

test('rows 68, 69: the only repeated study loses a row (unusable effect, unusable SE, or deleted): still fitted, and flagged', () => {
  const ref = F.cases.only_rep_excl;   // studies 1,2,3,4,5 with one row each = the data after the loss
  const full = { y: [0.3, 0.2, 0.5, 0.1, 0.45, -0.4], se: [0.2, 0.3, 0.15, 0.25, 0.1, 0.35], cl: [1, 1, 2, 3, 4, 5] };
  const variants = {
    deleted: text(full, 1),
    'effect NA': text({ ...full, y: full.y.map((y, i) => (i === 1 ? 'NA' : y)) }),
    'effect blank': text({ ...full, y: full.y.map((y, i) => (i === 1 ? '' : y)) }),
    'SE 0': text({ ...full, se: full.se.map((s, i) => (i === 1 ? 0 : s)) }),
    'SE NA': text({ ...full, se: full.se.map((s, i) => (i === 1 ? 'NA' : s)) }),
  };
  for (const [name, src] of Object.entries(variants)) {
    const p = page(src);
    assert.ok(p.results, `${name}: a result is shown (${p.message})`);
    assert.equal(p.results.k, 5); assert.equal(p.results.J, 5);
    compare(p.results, ref, name);
    assert.equal(p.results.variance_split_identified, false, name);
    if (name !== 'deleted') assert.match(p.message, /1 line\(s\) not used — line 2: (effect is not a number|SE is not a positive number)/, name);
    else assert.equal(p.message, '');
  }
  // the CHE panel needs a study with several rows to separate the two variances: it says so; the CE model fits
  const rows = ref.y.map((y, i) => ({ cluster: 'S' + ref.cl[i], y, v: ref.se[i] ** 2 }));
  assert.throws(() => CHE.fit(rows, { model: 'CHE', rho: 0.6 }), (e) => e.refusal === true && /Every study has one effect size/.test(e.message));
  const ce = CHE.fit(rows, { model: 'CE', rho: 0.6 });
  near(ce.mu, ref.mu, 'CE estimate'); near(ce.tau2, ref.s2b + ref.s2w, 'CE tau2'); near(ce.modelBased.se, ref.semu, 'CE SE');
});

test('rows 15, 24, 102: the page labels say what was computed (z interval, t prediction interval on J - 1 df; no Kenward-Roger, no null value, no preset tau)', () => {
  const p = page(text(F.cases.register)), r = p.results;
  assert.equal(r.estimator, 'REML'); assert.equal(r.pi_df_t, 5);
  for (const k of Object.keys(r)) assert.doesNotMatch(k, /kr|kenward|null|preset/i, 'no result is named for a method the page does not compute: ' + k);
  assert.doesNotMatch(html, /Kenward|tau\.preset|null\.effect/i);
  // CHE panel: three intervals, each with the reference distribution it used
  const rows = F.cases.register.y.map((y, i) => ({ cluster: 'S' + F.cases.register.cl[i], y, v: F.cases.register.se[i] ** 2 }));
  const c = CHE.fit(rows, { model: 'CHE', rho: 0.6 });
  assert.equal(c.modelBased.test, 'z'); assert.equal(c.cr1.test, 't'); assert.equal(c.cr1.df, 5); assert.equal(c.cr2.test, 't');
  assert.ok(c.cr2.df > 1 && c.cr2.df < 5 && !Number.isInteger(c.cr2.df), 'Satterthwaite df are used unrounded: ' + c.cr2.df);
  assert.ok(Math.abs(c.cr2.se - c.modelBased.se) > 1e-6 && Math.abs(c.cr1.se - c.cr2.se) > 1e-6, 'the robust intervals are not the model-based one');
  for (const o of [c.modelBased, c.cr1, c.cr2]) near(o.stat, c.mu / o.se, 'statistic is estimate / SE (test against 0)', 1e-12);
});
