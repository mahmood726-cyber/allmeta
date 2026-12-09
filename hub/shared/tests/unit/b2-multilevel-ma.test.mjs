// [B2] multilevel-ma: KNOWN_BUGS A2 (headline used the method-of-moments fit), B1 (parser:
// decimal commas and trailing junk read silently) and C2 (earlier results kept when too few rows).
// Each test states the REQUIREMENT, with a negative, so the defect cannot come back quietly.
// R reference: multilevel-ma/tests/fixtures/b2_reml_reference.{R,json} (metafor::rma.mv, REML).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const html = read('multilevel-ma/index.html');
const main = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
  .map(m => m[1]).find(s => s.includes('function drawForest('));
const R = JSON.parse(read('multilevel-ma/tests/fixtures/b2_reml_reference.json'));
const Z = 1.959963984540054;
const TOL = 1e-6; // the validated REML tolerance (P07: relative 1e-6, scaled by max(1, |ref|))
const close = (app, ref, label) => assert.ok(Number.isFinite(app) && Math.abs(app - ref) / Math.max(1, Math.abs(ref)) <= TOL,
  `${label}: app ${app} vs R ${ref}`);

const DEFAULT = ['1, 0.35, 0.12, outcome A', '1, 0.28, 0.11, outcome B', '1, 0.40, 0.14, outcome C',
  '2, 0.18, 0.09, primary', '2, 0.22, 0.10, secondary', '3, 0.50, 0.15, score-a', '3, 0.48, 0.14, score-b',
  '3, 0.55, 0.17, score-c', '4, 0.10, 0.08, main', '5, 0.25, 0.11, main', '5, 0.30, 0.13, sub',
  '6, 0.42, 0.13, main', '6, 0.38, 0.14, follow-up'].join('\n');

class El {
  constructor() { this.attrs = {}; this.hidden = false; this.textContent = ''; this.value = ''; this.markup = ''; }
  set innerHTML(m) { this.markup = m; } get innerHTML() { return this.markup; }
  setAttribute(k, v) { this.attrs[k] = String(v); } removeAttribute(k) { delete this.attrs[k]; }
  addEventListener() {} querySelectorAll() { return []; } appendChild() {}
}
function harness(src) {
  const els = new Map([...html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)].map(([tag, id]) => {
    const e = new El(); e.hidden = /\bhidden\b/.test(tag); return [id, e];
  }));
  els.get('src').value = src;
  const document = { head: new El(), createElement: () => new El(), getElementById: id => els.get(id) ?? null,
    querySelector: s => els.get(s.slice(1)) ?? null, querySelectorAll: () => [] };
  const noop = () => {}; const captured = {};
  const urlState = Object.assign(noop, { read: () => ({}), write: noop });
  const ctx = vm.createContext({ document, console, alm: {
    analysisLifecycle: fn => fn, csvUpload: noop, resultsExport: c => { captured.results = c; },
    plotExport: c => { captured.plot = c; }, axisControls: noop, urlState, resetUndo: noop, tooltips: noop } });
  ctx.window = ctx;
  for (const f of ['shared/stats-qt.js', 'shared/ma-core.js', 'shared/multilevel-reml.js']) vm.runInContext(read(f), ctx, { filename: f });
  vm.runInContext(main, ctx, { filename: 'multilevel-ma/index.html' });
  return {
    els, captured,
    run(v) { els.get('src').value = v; ctx.__almMlmaRun(); },
    parse: v => JSON.parse(JSON.stringify(ctx.__almMlmaParse(v))),
    get results() { const r = ctx._almLastMlma(); return r && JSON.parse(JSON.stringify(r)); },
    get reml() { const r = ctx.__almReml(); return r && JSON.parse(JSON.stringify(r)); },
  };
}
const diamond = svg => { const m = svg.match(/<polygon points="([^"]+)"/); return m && m[1].split(' ').map(p => p.split(',').map(Number)); };

// ---------------- A2: the headline is the validated REML fit ----------------
test('A2: exported headline (mu, SE, CI) is REML and matches metafor::rma.mv; MoM kept only under mom_*', () => {
  const h = harness(DEFAULT), r = h.results, ref = R.default_example;
  assert.equal(r.estimator, 'REML');
  close(r.mu, ref.mu, 'mu'); close(r.seMu, ref.se, 'se'); close(r.ci_lb_z, ref.ciLo, 'ci_lb'); close(r.ci_ub_z, ref.ciHi, 'ci_ub');
  close(r.sigma2_between, ref.sigma2Between, 'sigma2_between'); close(r.logLik, ref.logLik, 'logLik');
  // negative: the narrow method-of-moments SE must not be the headline
  assert.ok(Math.abs(r.mom_seMu - r.seMu) > 1e-3, 'MoM SE differs from REML SE in this example');
  assert.ok(Number.isFinite(r.mom_mu) && Number.isFinite(r.mom_ci_lb_hk) && Number.isFinite(r.mom_pi_lb), 'MoM values kept, prefixed');
  for (const k of ['seMuHK', 'ci_lb_hk', 'ci_ub_hk', 'pi_lb', 'pi_ub']) assert.equal(r[k], undefined, `unprefixed MoM key ${k} removed`);
});

test('A2: forest diamond is drawn at the REML estimate and REML 95% CI, not the MoM one', () => {
  const h = harness(DEFAULT), r = h.results, d = diamond(h.els.get('forest').innerHTML);
  assert.ok(d, 'diamond drawn');
  const [left, top, right] = d; // pl,y  px,y-8  ph,y
  const scale = (right[0] - left[0]) / (r.ci_ub_z - r.ci_lb_z);
  const pxFromLeft = left[0] + (r.mu - r.ci_lb_z) * scale;
  assert.ok(Math.abs(pxFromLeft - top[0]) < 1e-6, 'diamond centre sits at REML mu between REML CI ends');
  const momWidth = 2 * Z * r.mom_seMu * scale;
  assert.ok(Math.abs((right[0] - left[0]) - momWidth) > 1, 'diamond width is not the MoM interval');
});

test('A2: pooled table row, receipt label and grade bus carry REML', () => {
  const h = harness(DEFAULT), r = h.results;
  assert.match(h.els.get('body').innerHTML, new RegExp('Pooled \\(REML\\)'));
  assert.ok(h.els.get('body').innerHTML.includes(r.mu.toFixed(3)), 'pooled row shows REML mu');
  const receipt = h.captured.plot.getReceiptInput();
  assert.match(receipt.method, /REML/); assert.doesNotMatch(receipt.method, /method-of-moments/i);
  assert.match(h.els.get('summary').innerHTML, /not validated/i, 'MoM table is labelled as not validated');
});

// ---------------- B1: strict parser ----------------
test('B1: trailing junk is refused, not truncated ("0.4abc" is not 0.4)', () => {
  const h = harness(DEFAULT);
  assert.equal(h.parse('A, 0.4abc, 0.1, x').length, 0);
  assert.equal(h.parse('A, 0.4, 0.1x, x').length, 0);
  assert.equal(h.parse('A, 0.4, 0.1, x').length, 1);
  assert.equal(h.parse('cluster_0,1.5e-7,0.031622776601683794,row_1').length, 1, 'JS number strings (exponent) still accepted');
});

test('B1: a possible decimal-comma row is named in a warning, never read silently', () => {
  // Parser rule: read as main reads it (comma split) and warn on the line.
  const h = harness(DEFAULT);
  h.run('S1, 1,5, 0.2, outcome\nS1, 0.31, 0.12, b\nS2, 0.12, 0.09, a\nS3, 0.40, 0.15, a');
  assert.match(h.els.get('parse-msg').textContent, /line 1: read as effect 1, SE 5/i);
  assert.match(h.els.get('parse-msg').textContent, /decimal comma/i);
  assert.equal(h.els.get('parse-msg').hidden, false);
  // "S1, 0,25, 0,10" has no numeric SE split either way that main would refuse: SE 25 label "0, 10" is read and warned
  assert.equal(h.parse('S1, 0,25, 0.10').length, 1);
});

test('B1: semicolon- or tab-separated rows with decimal commas are read correctly (R reference)', () => {
  const src = '1; 0,25; 0,10; a\n1; 0,31; 0,12; b\n2; 0,12; 0,09; a\n2; 0,18; 0,11; b\n3; 0,40; 0,15; a';
  const h = harness(src), r = h.results, ref = R.semicolon_decimal_comma;
  assert.equal(r.k, 5);
  close(r.mu, ref.mu, 'mu'); close(r.seMu, ref.se, 'se');
  const tab = harness(src.replace(/; /g, '\t'));
  close(tab.results.mu, ref.mu, 'tab mu');
});

// ---------------- C2: no stale results ----------------
test('C2: fewer than three valid rows clears results, plot and exports, and says why', () => {
  const h = harness(DEFAULT);
  assert.ok(h.results, 'a good run first');
  h.run('A, 0.3, 0.1, x\nB, 0.4, 0.1, y');
  assert.equal(h.results, null, 'no exported results');
  assert.equal(h.reml, null);
  assert.doesNotMatch(h.els.get('summary').innerHTML, /<table/, 'no results table left in the summary');
  assert.match(h.els.get('summary').innerHTML, /at least 3/i, 'the reason is shown where the results were');
  assert.equal(h.els.get('forest').innerHTML, '', 'forest cleared');
  assert.equal(h.els.get('body').innerHTML, '', 'table cleared');
  assert.equal(h.captured.plot.getReceiptInput(), null, 'no receipt for stale results');
  assert.match(h.els.get('parse-msg').textContent, /at least 3/i);
  assert.equal(h.els.get('parse-msg').hidden, false);
  h.run(DEFAULT);
  assert.ok(h.results, 'recovers on valid input');
  assert.equal(h.els.get('parse-msg').hidden, true, 'message cleared after a good run');
});
