// [B2] multilevel-ma review of PR #763: defects and R gaps found after the A2/B1/C2 fix.
// Each test states the requirement against metafor::rma.mv, with the R values in
// multilevel-ma/tests/fixtures/b2_review_reference.{R,json}.
//   1. one study only: metafor fixes the between-study variance at 0; the page reported an
//      arbitrary between-study variance and a headline SE/CI that depended on it.
//   2. one effect per study: the split of the two variances is not identified; the page must say so.
//   3. parser: a decimal comma in the SE of a comma-separated row ("1, 0.5, 1,25") was read as SE = 1.
//   4. CSV upload: an effect of exactly 0 was refused, and a quoted study name with a comma was refused.
//   5. R gaps: the REML fit lacked metafor's prediction interval, Q_E test and I2 by level.
//   6. the extras parser (plus-ui.js) read decimal-comma rows the page refuses as other numbers.
//   7. the MoM comparison block showed a t_1 HKSJ interval labelled t_0 for one study.
//   8. advantage: at a between-study boundary the page reaches the closed-form REML optimum; metafor
//      stops 1.9e-6 away (the P07-RPAR-01 TODO is an R convergence limit, not an app error).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const html = read('multilevel-ma/index.html');
const main = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
  .map(m => m[1]).find(s => s.includes('function drawForest('));
const R = JSON.parse(read('multilevel-ma/tests/fixtures/b2_review_reference.json'));
const TOL = 1e-6; // relative, scaled by max(1, |ref|), as the P07 / B2 REML checks
const close = (app, ref, label) => assert.ok(Number.isFinite(app) && Math.abs(app - ref) / Math.max(1, Math.abs(ref)) <= TOL,
  `${label}: app ${app} vs R ${ref}`);
const CASES = {
  default_example: '1, 0.35, 0.12, outcome A\n1, 0.28, 0.11, outcome B\n1, 0.40, 0.14, outcome C\n2, 0.18, 0.09, primary\n2, 0.22, 0.10, secondary\n3, 0.50, 0.15, score-a\n3, 0.48, 0.14, score-b\n3, 0.55, 0.17, score-c\n4, 0.10, 0.08, main\n5, 0.25, 0.11, main\n5, 0.30, 0.13, sub\n6, 0.42, 0.13, main\n6, 0.38, 0.14, follow-up',
  one_study: 'S1, 0.10, 0.10, a\nS1, 0.30, 0.14, b\nS1, 0.20, 0.12, c\nS1, 0.50, 0.17, d',
  one_effect_per_study: 'S1, 0.10, 0.10, a\nS2, 0.30, 0.14, a\nS3, 0.20, 0.12, a\nS4, 0.50, 0.17, a\nS5, 0.80, 0.14, a\nS6, -0.10, 0.10, a',
};
CASES.konstantopoulos2011 = JSON.parse(read('hub/shared/tests/_kon_data.json'))
  .map(r => `${r.district}, ${r.yi}, ${Math.sqrt(r.vi)}`).join('\n');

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
    els, captured, ctx,
    run(v) { els.get('src').value = v; ctx.__almMlmaRun(); },
    parse: v => JSON.parse(JSON.stringify(ctx.__almMlmaParse(v))),
    get results() { const r = ctx._almLastMlma(); return r && JSON.parse(JSON.stringify(r)); },
    get reml() { const r = ctx.__almReml(); return r && JSON.parse(JSON.stringify(r)); },
    load(rows) { ctx.__almLoad(rows); },
  };
}

// ---------------- 1. one study only ----------------
test('one study: between-study variance is fixed at 0 as in metafor, and the headline SE/CI match R', () => {
  const h = harness(CASES.one_study), r = h.results, ref = R.one_study;
  assert.ok(r, 'a result is shown');
  assert.equal(ref.sigma2BetweenFixed, true);
  close(r.mu, ref.mu, 'mu'); close(r.seMu, ref.se, 'se');
  close(r.ci_lb_z, ref.ciLo, 'ci_lb'); close(r.ci_ub_z, ref.ciHi, 'ci_ub');
  assert.equal(r.sigma2_between, 0, 'between-study variance fixed at 0');
  close(r.sigma2_within, ref.sigma2Within, 'sigma2_within');
  close(r.logLik, ref.logLik, 'logLik');
  assert.match(h.els.get('summary').innerHTML, /one study|single study/i, 'the page says why the between-study variance is 0');
});

// ---------------- 2. one effect per study ----------------
test('one effect per study: the page says the variance split is not identified; the total and headline match R', () => {
  const h = harness(CASES.one_effect_per_study), r = h.results, ref = R.one_effect_per_study;
  close(r.mu, ref.mu, 'mu'); close(r.seMu, ref.se, 'se');
  close(r.sigma2_between + r.sigma2_within, ref.sigma2Total, 'sigma2 total');
  assert.equal(r.variance_split_identified, false);
  assert.match(h.els.get('summary').innerHTML, /not identified|cannot be separated/i);
  const ok = harness(CASES.default_example).results;
  assert.equal(ok.variance_split_identified, true, 'identified when some study has two or more effects');
});

// ---------------- 3. parser ----------------
test('parser: a possible decimal comma in a comma row is read as main reads it, with a warning on the line', () => {
  // Parser rule (Codex round 2): "S1, 0.5, 1,25" may be SE 1 with label "25" or SE 1.25; it cannot be told
  // from a numeric label, so it is read as main reads it and the line is named with the repair.
  const h = harness(CASES.default_example);
  assert.deepEqual(h.parse('S1, 0.5, 1,25').map(r => [r.te, r.se, r.label]), [[0.5, 1, '25']]);
  assert.equal(h.parse('S1, 0.5, 1.25, outcome 2').length, 1, 'a decimal-point SE with a label is still read');
  h.run('S1, 0.5, 1,25\n' + CASES.default_example);
  assert.match(h.els.get('parse-msg').textContent, /line 1: read as effect 0.5, SE 1, label "25"; if a decimal comma was meant/i);
});
test('Codex #763: numeric labels are read, not refused (main reads them)', () => {
  const h = harness(CASES.default_example);
  for (const [line, want] of [['A, 1, 0.1, 2020', [1, 0.1, '2020']], ['S1, 0, 0.12, 1', [0, 0.12, '1']]])
    assert.deepEqual(h.parse(line).map(r => [r.te, r.se, r.label]), [want], line);
});
test('Codex #763: a ";" inside the label of a comma row stays in the label (main reading)', () => {
  const h = harness(CASES.default_example);
  assert.deepEqual(h.parse('A, 0.2, 0.1, visit; 4; 0.2').map(r => [r.te, r.se, r.label]), [[0.2, 0.1, 'visit; 4; 0.2']]);
  assert.deepEqual(h.parse('S1, 0.35, 0.12, outcome A; primary').map(r => [r.te, r.se, r.label]), [[0.35, 0.12, 'outcome A; primary']]);
  // ';' rows with decimal commas are still split on ';'
  assert.deepEqual(h.parse('1; 0,25; 0,10; a').map(r => [r.te, r.se, r.label]), [[0.25, 0.1, 'a']]);
});
test('Codex #763: the weight column is the REML weight beside the REML pooled row (metafor weights(rma.mv))', () => {
  const h = harness(CASES.default_example);
  // R 4.x, metafor 4.4: weights(rma.mv(yi, se^2, random = ~1|study/es)) on the built-in example.
  const ref = [8.495676, 9.465024, 6.797948, 11.776500, 10.831733, 5.674446, 6.244120, 4.691803, 8.137547, 8.312276, 7.007684, 6.548222, 6.017021];
  const cells = [...h.els.get('body').innerHTML.matchAll(/<td>([0-9.]+)%<\/td><\/tr>/g)].map(m => Number(m[1]));
  assert.deepEqual(cells.slice(0, ref.length), ref.map(x => Number(x.toFixed(1))));
});

// ---------------- 4. CSV upload ----------------
test('CSV upload: an effect of exactly 0 and a quoted study name with a comma are kept (R reference)', () => {
  const h = harness(CASES.default_example), ref = R.csv_zero_and_comma;
  // rows as alm.csvUpload hands them over (float columns are numbers, RFC-4180 quotes removed)
  h.load([
    { study: 'Smith, 2010', effect: 0, SE: 0.10, label: 'a' },
    { study: 'Smith, 2010', effect: 0.31, SE: 0.12, label: 'b; adjusted' },
    { study: 'Jones', effect: 0.12, SE: 0.09, label: 'a' },
    { study: 'Jones', effect: 0.18, SE: 0.11, label: null },
    { study: 'Lee', effect: 0.40, SE: 0.15, label: 'a' }]);
  const r = h.results;
  assert.equal(h.els.get('parse-msg').textContent, '', 'no line refused');
  assert.equal(r.k, 5); assert.equal(r.J, 3);
  close(r.mu, ref.mu, 'mu'); close(r.seMu, ref.se, 'se');
  assert.match(h.els.get('body').innerHTML, /Smith, 2010/, 'study name kept whole');
  assert.match(h.els.get('body').innerHTML, /b; adjusted/, 'label kept whole');
  assert.doesNotMatch(h.els.get('body').innerHTML, /null/, 'a missing label is blank, not "null"');
});

// ---------------- 5. R gaps: prediction interval, Q_E, I2 by level ----------------
for (const name of ['konstantopoulos2011', 'default_example']) {
  test(`REML extras match metafor (${name}): predict() PI, Q_E test, I2 by level`, () => {
    const h = harness(CASES[name]), r = h.results, ref = R[name];
    assert.equal(r.k, ref.k); assert.equal(r.J, ref.J);
    close(r.mu, ref.mu, 'mu'); close(r.seMu, ref.se, 'se');
    close(r.pi_lb_z, ref.piLo, 'pi_lb (z, metafor predict)'); close(r.pi_ub_z, ref.piHi, 'pi_ub (z)');
    close(r.pi_lb_t, ref.piLoT, 'pi_lb (t, J-1 df)'); close(r.pi_ub_t, ref.piHiT, 'pi_ub (t)');
    close(r.QE, ref.QE, 'QE'); assert.equal(r.QE_df, ref.QEdf);
    assert.ok(Math.abs(r.QE_p - ref.QEp) <= 1e-9 * ref.QEp, `QE_p (relative 1e-9, also for p = 1.8e-88): app ${r.QE_p} vs R ${ref.QEp}`);
    close(r.reml_I2_between, ref.I2Between, 'I2 between'); close(r.reml_I2_within, ref.I2Within, 'I2 within');
    close(r.reml_I2_total, ref.I2Total, 'I2 total');
    const s = h.els.get('summary').innerHTML;
    assert.match(s, /prediction interval/i); assert.match(s, /Q<sub>E<\/sub>|Q_E|QE/);
    assert.ok(s.includes(r.pi_lb_z.toFixed(3)) && s.includes(r.QE.toFixed(2)), 'shown in the REML table');
  });
}

// ---------------- 6. extras parser agrees with the page parser ----------------
// The extras (#alm-plus) read the same Effect sizes box with their own parser, which split on ","
// only: a decimal-comma row the page refuses ("1, 0,35, 0,12") was analysed by the extras as
// effect 0 and SE 35, and ";"/tab input the page reads was refused by the extras.
function plusRows(text) {
  const ids = new Map();
  class Node0 {
    constructor() { this.children = []; this.style = {}; this.dataset = {}; this.text = ''; }
    set id(v) { ids.set(v, this); }
    set textContent(v) { this.text = String(v); } get textContent() { return this.text; }
    append(c) { this.children.push(c); } replaceChildren() { this.children = []; }
    setAttribute() {} addEventListener() {}
  }
  const document = { getElementById: id => ids.get(id), createElement: () => new Node0(), createElementNS: () => new Node0() };
  document.createElement('section').id = 'alm-plus';
  const src = document.createElement('textarea'); src.id = 'src'; src.value = text;
  const c = vm.createContext({ document, setInterval() {}, setTimeout(fn) { fn(); } });
  c.window = c;
  vm.runInContext(read('multilevel-ma/plus-ui.js'), c, { filename: 'multilevel-ma/plus-ui.js' });
  try { return { rows: JSON.parse(JSON.stringify(c.AlmMultilevelPlus.rows())) }; } catch (e) { return { reason: e.message }; }
}

test('extras parser: reads every row as the page does (possible decimal commas included, which the page warns on)', () => {
  const page = harness(CASES.default_example);
  for (const text of ['S1, 0.5, 1,25\nA, 0.2, 0.1\nB, 0.3, 0.1',
    'Smith, 2010, 0.3, 0.1\nA, 0.2, 0.1\nB, 0.3, 0.1', 'A, 0.2, 0.1, visit; 4; 0.2\nB, 0.3, 0.1\nC, 0.1, 0.2']) {
    const out = plusRows(text);
    assert.ok(out.rows, `extras read ${JSON.stringify(text)}: ${out.reason}`);
    assert.deepEqual(out.rows.map(r => [r.cluster, r.y, +r.v.toFixed(12)]),
      page.parse(text).map(r => [r.study, r.te, +(r.se * r.se).toFixed(12)]));
  }
  const semi = '1; 0,25; 0,10; a\n1; 0,31; 0,12; b\n2; 0,12; 0,09; a';
  for (const text of [semi, semi.replace(/; /g, '\t')]) {
    const out = plusRows(text);
    assert.ok(out.rows, `extras read ${JSON.stringify(text)}: ${out.reason}`);
    assert.deepEqual(out.rows.map(r => [r.cluster, r.y, +r.v.toFixed(12)]),
      page.parse(text).map(r => [r.study, r.te, +(r.se * r.se).toFixed(12)]));
  }
  assert.equal(plusRows('A,0x1F,0.1\nA,2,0.1\nB,3,0.1').reason,
    'Row 1: need a study label, a finite effect and a positive standard error', 'existing refusal text unchanged');
});

// ---------------- 7. MoM comparison block with one study ----------------
test('MoM block with one study: no HKSJ interval labelled t_0 (it used t_1) and no exported HKSJ limits', () => {
  const h = harness(CASES.one_study), r = h.results, s = h.els.get('summary').innerHTML;
  assert.doesNotMatch(s, /t<sub>0<\/sub>/, 'no t_0 interval');
  assert.match(s, /HKSJ[^<]*<\/td><td colspan="2">not available/i, 'the row says the interval is not available');
  assert.equal(r.mom_ci_lb_hk, null); assert.equal(r.mom_ci_ub_hk, null);
  const ok = harness(CASES.default_example).results;
  assert.ok(Number.isFinite(ok.mom_ci_lb_hk), 'kept with two or more studies');
});

// ---------------- 8. advantage over R at a boundary (closed form) ----------------
// Equal sampling variances, between-study variance at its boundary 0: the REML within-study
// variance has the closed form sum((y - mean)^2) / (k - 1) - v = 1.1455 exactly. metafor's
// nlminb stops at 1.14549779 (P07 fixture, TODO P07-RPAR-01: relative error 1.9e-6); the page
// reaches the closed form and a higher restricted log-likelihood.
test('boundary case: page REML within-study variance equals the closed form to 1e-8 (metafor: 1.9e-6 off)', () => {
  const h = harness('A, -1, 0.25\nA, 1, 0.25\nB, -0.9, 0.25\nB, 0.9, 0.25\nC, -1.1, 0.25\nC, 1.1, 0.25');
  const r = h.results, y = [-1, 1, -0.9, 0.9, -1.1, 1.1];
  const exact = y.reduce((a, v) => a + v * v, 0) / 5 - 0.0625;
  assert.ok(Math.abs(r.sigma2_within - exact) / exact < 1e-8, `sigma2_within ${r.sigma2_within} vs closed form ${exact}`);
  assert.ok(r.sigma2_between < 1e-10);
  assert.ok(r.logLik >= -7.567107915772418, 'restricted log-likelihood not below metafor\'s');
});

// ---------------- 8. Codex/agy round 11 of #763: separator choice, decimal commas, CSV load ----------------
const fields = (h, t) => h.parse(t).map(r => [r.study, r.te, r.se, r.label]);
test('agy #763 r11: ";" before the commas makes a ";" row ("S1; 0.35; 0.12; arms 1, 2, 3"), in the page and the extras', () => {
  const h = harness(CASES.default_example);
  const text = 'S1; 0.35; 0.12; arms 1, 2, 3\nS2; 0.2; 0.1; arms 1, 2, 0\nS2; 0.3; 0.1; x';
  assert.deepEqual(fields(h, text), [['S1', 0.35, 0.12, 'arms 1, 2, 3'], ['S2', 0.2, 0.1, 'arms 1, 2, 0'], ['S2', 0.3, 0.1, 'x']]);
  const out = plusRows(text);
  assert.deepEqual(out.rows.map(r => [r.cluster, r.y, +r.v.toFixed(12)]), [['S1', 0.35, 0.0144], ['S2', 0.2, 0.01], ['S2', 0.3, 0.01]]);
});
test('Codex #763 r11: a tab inside a comma row\'s label keeps the comma reading; tab padding after commas is read', () => {
  const h = harness(CASES.default_example);
  assert.deepEqual(fields(h, 'A, 0.2, 0.1, visit\t0.9\t0.05'), [['A', 0.2, 0.1, 'visit\t0.9\t0.05']]);
  assert.deepEqual(fields(h, 'A,\t0.2,\t0.1'), [['A', 0.2, 0.1, '']]);
  assert.deepEqual(fields(h, 'Smith, J\t0.2\t0.1\tx'), [['Smith, J', 0.2, 0.1, 'x']]);
  assert.deepEqual(fields(h, '1\t0,25\t0,10'), [['1', 0.25, 0.1, '']]);
  assert.deepEqual(plusRows('A, 0.2, 0.1, visit\t0.9\t0.05\nB, 0.3, 0.1\nB, 0.4, 0.1').rows.map(r => [r.cluster, r.y]), [['A', 0.2], ['B', 0.3], ['B', 0.4]]);
});
test('#763 r12: five whole numbers are read, with a warning, unless they can only be decimal commas', () => {
  const h = harness(CASES.default_example);
  h.run('1, 0,35, 0,12\n' + CASES.default_example);
  assert.match(h.els.get('parse-msg').textContent, /line 1: 5 columns: numbers split at a decimal comma \(effect 0, SE 35, then "0, 12"\)/);
  for (const row of ['A, 1, 2, 2020, 3', 'Study A, 1, 2, 3, 4', 'Study A, 1, 2, -3, 4'])
    assert.deepEqual(fields(h, row).map(r => r.slice(1, 3)), [[1, 2]], row);
  assert.deepEqual(plusRows('A, 1, 2, 2020, 3\nB, 0.3, 0.1\nB, 0.4, 0.1').rows.map(r => [r.cluster, r.y]), [['A', 1], ['B', 0.3], ['B', 0.4]]);
  assert.equal(h.parse('A, 0.2, 0.1, 2020, 3').length, 1, 'a decimal-point row with numeric labels is still read');
});
test('agy #763 r11: the extras show the page\'s warning on a possible decimal comma ("S1, 0.5, 1,25")', () => {
  const ids = new Map();
  class N { constructor() { this.style = {}; this.dataset = {}; this.text = ''; this.children = []; } set id(v) { ids.set(v, this); }
    set textContent(v) { this.text = String(v); } get textContent() { return this.text; } append(c) { this.children.push(c); }
    replaceChildren() { this.children = []; } setAttribute() {} addEventListener() {} }
  const document = { getElementById: id => ids.get(id), createElement: () => new N(), createElementNS: () => new N() };
  document.createElement('section').id = 'alm-plus';
  const src = document.createElement('textarea'); src.id = 'src'; src.value = 'S1, 0.5, 1,25\nS1, 0.2, 0.1\nB, 0.3, 0.1\nB, 0.1, 0.2';
  const c = vm.createContext({ document, setInterval() {}, setTimeout(fn) { fn(); }, Math, JSON, Number, Object, Array });
  c.window = c;
  vm.runInContext(read('multilevel-ma/plus-ui.js'), c, { filename: 'multilevel-ma/plus-ui.js' });
  c.AlmMultilevelPlus.rows();
  assert.equal(c.AlmMultilevelPlus.warnings().length, 1);
  assert.match(c.AlmMultilevelPlus.warnings()[0], /row 1 read as effect 0.5, SE 1, label "25"/);
});
test('Codex #763 r11: CSV load keeps a tab inside a study name ("Trial<TAB>1" and "Trial 1" stay two studies)', () => {
  const h = harness(CASES.default_example);
  h.ctx.__almLoad([{ study: 'Trial\t1', effect: '0.1', SE: '0.1' }, { study: 'Trial\t1', effect: '0.2', SE: '0.1' },
    { study: 'Trial 1', effect: '0.8', SE: '0.1' }, { study: 'Trial 1', effect: '0.9', SE: '0.1' }]);
  assert.deepEqual(fields(h, h.els.get('src').value).map(r => r[0]), ['Trial\t1', 'Trial\t1', 'Trial 1', 'Trial 1']);
  // a value that cannot be written back unchanged refuses the load and leaves the box as it was
  const before = h.els.get('src').value;
  h.ctx.__almLoad([{ study: 'A\tB, C', effect: '0.1', SE: '0.1' }, { study: 'D', effect: '0.2', SE: '0.1' }]);
  assert.equal(h.els.get('src').value, before);
  assert.match(h.els.get('parse-msg').textContent, /CSV not loaded: row 1 cannot be written/);
});
test('#763 r12: a row two separators can read takes the one the other rows use, and is always warned on', () => {
  const h = harness(CASES.default_example);
  // Codex: a comma list (main's reading) whose first label holds semicolons
  const comma = 'A; 1; 2; x, 0.2, 0.1\nB, 0.3, 0.1\nC, 0.4, 0.1';
  assert.deepEqual(fields(h, comma).map(r => r.slice(0, 3)), [['A; 1; 2; x', 0.2, 0.1], ['B', 0.3, 0.1], ['C', 0.4, 0.1]]);
  h.run(comma + '\nC, 0.5, 0.1');
  assert.match(h.els.get('parse-msg').textContent, /line 1: read as study "A; 1; 2; x", effect 0.2, SE 0.1; it could also be study "A", effect 1, SE 2/);
  // agy: a tab list whose first study name holds commas and numbers
  const tabs = 'Smith, 1, 2, arm A\t0.35\t0.12\ta\nB\t0.3\t0.1\tb\nB\t0.4\t0.1\tc';
  assert.deepEqual(fields(h, tabs).map(r => r.slice(0, 3)), [['Smith, 1, 2, arm A', 0.35, 0.12], ['B', 0.3, 0.1], ['B', 0.4, 0.1]]);
  assert.deepEqual(plusRows(tabs).rows.map(r => [r.cluster, r.y]), [['Smith, 1, 2, arm A', 0.35], ['B', 0.3], ['B', 0.4]]);
  assert.deepEqual(plusRows(comma + '\nC, 0.5, 0.1').rows.map(r => [r.cluster, r.y]), [['A; 1; 2; x', 0.2], ['B', 0.3], ['C', 0.4], ['C', 0.5]]);
});
test('Codex #763 r12: a malformed comma row in a comma list is refused, not read by the semicolons in its label', () => {
  const h = harness(CASES.default_example);
  const text = 'A, 0.4abc, 0.1, visit; 4; 0.2\nB, 0.3, 0.1\nB, 0.4, 0.1\nC, 0.5, 0.1';
  assert.deepEqual(fields(h, text).map(r => r[0]), ['B', 'B', 'C']);
  h.run(text);
  assert.match(h.els.get('parse-msg').textContent, /line 1: effect is not a number/);
  assert.match(plusRows(text).reason, /^Row 1: need a study label, a finite effect/);
});
test('agy #763 r12: CSV load keeps a study name holding commas and numbers', () => {
  const h = harness(CASES.default_example);
  h.ctx.__almLoad([{ study: 'Smith, 1, 2, arm A', effect: '0.35', SE: '0.12', label: 'a' }, { study: 'B', effect: '0.3', SE: '0.1', label: 'b' }, { study: 'B', effect: '0.4', SE: '0.1', label: 'c' }]);
  assert.deepEqual(fields(h, h.els.get('src').value), [['Smith, 1, 2, arm A', 0.35, 0.12, 'a'], ['B', 0.3, 0.1, 'b'], ['B', 0.4, 0.1, 'c']]);
});

// Codex on #2170: an SE written "02", or a numeric label "0, 12", dropped the row although nothing else in the table
// used decimal commas. metafor 4.8-0 on the four rows: 3.154 (2.067 to 4.241); without row 1: 3.000 (1.868 to 4.132).
test('one sign of a decimal comma does not drop a row; the rest of the table can settle it', () => {
  const h = harness(CASES.default_example), rest = '\nB, 3, 1, b\nC, 2, 1, c\nD, 4, 1, d';
  assert.deepEqual(fields(h, 'A, 5, 02, 2020' + rest), [['A', 5, 2, '2020'], ['B', 3, 1, 'b'], ['C', 2, 1, 'c'], ['D', 4, 1, 'd']]);
  assert.deepEqual(fields(h, 'A, 5, 2, 0, 12' + rest)[0], ['A', 5, 2, '0, 12']);
  assert.deepEqual(plusRows('A, 5, 02, 2020' + rest).rows.map(r => [r.cluster, r.y, r.v]), [['A', 5, 4], ['B', 3, 1], ['C', 2, 1], ['D', 4, 1]]);
  h.run('A, 5, 02, 2020' + rest);
  assert.match(h.els.get('parse-msg').textContent, /line 1: read as effect 5, SE 02, label "2020"; if a decimal comma was meant/);
  // the whole table in that form, or one certain row beside it, is a table with decimal commas
  for (const t of ['A, 1,35, 0,12\nB, 1,28, 0,11\nC, 2,18, 0,09', 'A, 1,35, 0,12\nB, 0,28, 0,11']) {
    assert.deepEqual(fields(h, t), [], t);
    assert.match(plusRows(t).reason, /decimal comma/);
  }
});

test('"A, 0,05, 0.12" is an effect of 0.05 split at its comma, not effect 0 with SE 5', () => {
  const h = harness(CASES.default_example), rest = '\nB, 0.3, 0.1, b\nC, 0.2, 0.1, c';
  assert.deepEqual(fields(h, 'A, 0,05, 0.12' + rest).map(r => r[0]), ['B', 'C']);
  assert.match(plusRows('A, 0,05, 0.12' + rest).reason, /decimal comma/);
  assert.deepEqual(fields(h, 'A, 0, 5, 0.12' + rest)[0], ['A', 0, 5, '0.12']);
});
