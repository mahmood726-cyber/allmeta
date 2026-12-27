// Bad input may not leave an earlier analysis on screen or in an export, and no row may be dropped or
// half-read. Found by feeding bad data to every page: multi-outcome-ma threw "singular" on a zero SE and kept
// the previous estimates; workbench kept its tile captions, and dropped some rows without a word.
// (Workbench names a line it cannot read and pools the readable ones, the rule set in #1521; multi-outcome refuses.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

const GOOD = 'Trial 1, -0.30, 0.12, -0.40, 0.15\nTrial 2, -0.22, 0.10, -0.35, 0.12\nTrial 3, -0.45, 0.18, NA, NA\nTrial 4, -0.18, 0.09, -0.28, 0.11';
function mo() {
  const p = loadPage('multi-outcome-ma/index.html', { shared: ['shared/ma-core.js', 'shared/multi-outcome-ma.js'] });
  const run = (src, rho = '0.5') => {
    p.el('src').value = src; p.el('f-rho-within').value = rho; p.fire('btn-run');
    return { summary: text(p.el('bivariate-summary').innerHTML), compare: p.el('qs:#compare-table tbody').innerHTML,
      sigma: p.el('qs:#sigma-table tbody').innerHTML, out: p.ctx.__almLastMultiOutcome ? p.ctx.__almLastMultiOutcome() : null };
  };
  return run;
}

const BAD = [
  ['zero SE', GOOD.replace('0.12, -0.40', '0, -0.40'), /"Trial 1", outcome 1 needs a positive finite SE/],
  ['negative SE', GOOD.replace('-0.28, 0.11', '-0.28, -0.11'), /"Trial 4", outcome 2 needs a positive finite SE/],
  ['part-number', GOOD.replace('0.10,', '0.10x,'), /line 2 \("Trial 2"\), outcome 1 has an invalid SE/],
  ['decimal comma (6 fields)', GOOD.replace('-0.22', '-0,22'), /line 2 \("Trial 2"\) has \d fields/],
  ['missing field', GOOD.replace(', 0.12\n', '\n'), /line 2 \("Trial 2"\) has \d fields/],
  ['SE without effect', GOOD.replace('NA, NA', 'NA, 0.2'), /line 3 \("Trial 3"\), outcome 2 has an SE but no effect/],
  ['effect without SE', GOOD.replace('NA, NA', '-0.5, NA'), /"Trial 3", outcome 2 needs a positive finite SE/],
  ['overflow', GOOD.replace('-0.30', '1e999'), /line 1 \("Trial 1"\), outcome 1 has an invalid effect/],
  ['empty', '', /Need ≥ 2 studies/],
  ['one outcome 2', GOOD.replace('-0.35, 0.12', 'NA, NA').replace('-0.28, 0.11', 'NA, NA'), /Outcome 2 needs observations from at least 2 studies/],
];
for (const [name, src, message] of BAD) {
  test(`multi-outcome-ma: ${name} is refused by line and clears the previous fit`, () => {
    const run = mo(), ok = run(GOOD);
    assert.match(ok.summary, /μ̂₁ \(joint\) -0\.\d{4}/); assert.ok(ok.out.bivariate); assert.ok(ok.compare.length && ok.sigma.length);
    const r = run(src);
    assert.match(r.summary, message); assert.doesNotMatch(r.summary, /\(joint\)/);
    assert.equal(r.compare, ''); assert.equal(r.sigma, ''); assert.equal(r.out, null);
    assert.ok(run(GOOD).out.bivariate, 'recovers');
  });
}
test('multi-outcome-ma: rho_within at or beyond 1, or blank, is refused', () => {
  const run = mo();
  for (const rho of ['1', '-1', '1.5', '', 'x']) { const r = run(GOOD, rho); assert.match(r.summary, /Within-study correlation must be/); assert.equal(r.out, null); }
  assert.ok(run(GOOD, '0').out && run(GOOD, '-0.99').out);
});
test('multi-outcome-ma: a header row and tabs are read; the fit is unchanged', () => {
  const run = mo(), a = run(GOOD).out.bivariate.mu;
  assert.deepEqual(run('study, y1, se1, y2, se2\n' + GOOD).out.bivariate.mu, a);
  assert.deepEqual(run(GOOD.replace(/, /g, '\t')).out.bivariate.mu, a);
});

const WB = '# logOR\nTrial A, -0.22, 0.11\nTrial B, -0.31, 0.14\nTrial C, 0.04, 0.19\nTrial D, -0.18, 0.09';
const STATS = ['tile-forest-stat', 'tile-funnel-stat', 'tile-het-stat', 'tile-tsa-stat'];
function wb(data) {
  const p = loadPage('workbench/index.html', { shared: ['shared/ma-core.js', 'shared/heterogeneity-ci.js'],
    pick: s => s.includes('"workbench-v1"'), storage: { 'workbench-v1': JSON.stringify({ data: WB }) } });
  assert.match(p.el('tile-forest-stat').textContent, /^Pooled -0\.\d/);
  p.el('f-data').value = data; p.el('f-data').__fire('input');
  return p;
}
function cleared(p) {
  for (const id of STATS) assert.equal(p.el(id).textContent, '', id);
  for (const id of ['tile-forest', 'tile-funnel', 'tile-het', 'tile-tsa']) assert.equal(p.el(id).innerHTML, '', id);
  assert.match(p.el('headline').innerHTML, /at least 2 studies/);
}
for (const [name, data, message] of [
  ['empty', '', null], ['comments only', '# a\n# b', null],
  ['no readable row', 'Trial A, -0.22, 0.1l\nTrial B, -0.3l, 0.14', /Line 2: non-numeric/],
  ['values beyond floating point', WB.replace(/(\d\.\d+)/g, '$1e200'), /Line 2: SE too small or too large/],
]) {
  test(`workbench: ${name} leaves no earlier result`, () => {
    const p = wb(data);
    cleared(p);
    if (message) assert.match(p.el('warn-banner').innerHTML, message);
  });
}
for (const [name, data, message] of [
  ['a bad first row', WB.replace('-0.22', '-0.2l'), /Line 2: non-numeric/], ['trailing junk', WB.replace('0.19', '0.19x'), /Line 4: non-numeric/],
  ['zero SE', WB.replace('0.14', '0'), /Line 3: SE≤0/], ['one short row', WB + '\nTrial E', /Line 6: &lt;3 columns/],
]) {
  test(`workbench: ${name} is named in the notes`, () => assert.match(wb(data).el('warn-banner').innerHTML, message));
}
test('workbench: a header row is skipped and does not change the result', () => {
  const a = wb(WB + '\n').el('headline').innerHTML;
  assert.equal(wb('Study, logOR, SE\n' + WB).el('headline').innerHTML, a);
});

// A first study whose numbers are missing markers (NA, NR, "not reported") is a study, not a header.
for (const mark of ['NA', 'NR', 'n/a', '"NA"', 'not reported', '.', '-']) {
  test(`workbench: a first study with ${mark} is named by line, not skipped as a header`, () => {
    const p = wb(`Trial X, ${mark}, ${mark}\n` + WB.replace('# logOR\n', ''));
    assert.match(p.el('warn-banner').innerHTML, /Line 1: /);
  });
  test(`multi-outcome-ma: a first study with ${mark} is named by line, not skipped as a header`, () => {
    const run = mo(); run(GOOD);
    const r = run(`Trial X, ${mark}, ${mark}, ${mark}, ${mark}\n` + GOOD);
    assert.match(r.summary, /line 1 /); assert.equal(r.out, null);
  });
}

// Codex second review of #903: any non-numeric first row that was not on the missing-marker list was still skipped as a
// header ("not estimable", RevMan's wording), and the rest pooled. Only a row whose number columns are column names
// is a header now.
for (const mark of ['not estimable', 'N.A.', 'unavailable']) {
  test(`workbench: a first study with "${mark}" is named by line, not skipped as a header`, () => {
    const p = wb(`Trial X, ${mark}, ${mark}\n` + WB.replace('# logOR\n', ''));
    assert.match(p.el('warn-banner').innerHTML, /Line 1: /);
  });
  test(`multi-outcome-ma: a first study with "${mark}" is named by line, not skipped as a header`, () => {
    const run = mo(); run(GOOD);
    const r = run(`Trial X, ${mark}, ${mark}, ${mark}, ${mark}\n` + GOOD);
    assert.match(r.summary, /line 1 /); assert.equal(r.out, null);
  });
}
test('workbench and multi-outcome-ma: common header spellings are still skipped', () => {
  const a = wb(WB + '\n').el('headline').innerHTML;
  for (const h of ['Study, Effect estimate, Std. error', 'study,yi,sei', 'Trial, log OR, SE(logOR)', 'Study, MD, SE'])
    assert.equal(wb(h + '\n' + WB.replace('# logOR\n', '')).el('headline').innerHTML, a, h);
  const run = mo(), m = run(GOOD).out.bivariate.mu;
  assert.deepEqual(run('Study, est1, se1, est2, se2\n' + GOOD).out.bivariate.mu, m);
});
// Codex second review of #903: "Trial A, -0,22, 0.11" was read as label "Trial A, -0", estimate 22, and pooled 5.388.
test('workbench: a decimal comma that leaves a signed number at the end of the label is refused by line', () => {
  for (const row of ['Trial A, -0,22, 0.11', 'Trial A, -0.22, 0,11']) {
    const p = wb(WB.replace('Trial A, -0.22, 0.11', row));
    assert.match(p.el('warn-banner').innerHTML, /Line 2: [^<]*decimal comma/);
    assert.equal(p.el('headline').innerHTML, wb(WB.replace('Trial A, -0.22, 0.11\n', '')).el('headline').innerHTML, 'the line is not used');
  }
});
test('workbench: an unsigned number before whole-number values is analysed as on main and named in a note', () => {
  const p = wb(WB.replace('Trial A, -0.22, 0.11', 'Trial A, 0,22, 0.11'));
  assert.match(p.el('tile-forest-stat').textContent, /^Pooled/);
  assert.match(p.el('warn-banner').innerHTML, /Line 2: [^<]*decimal comma/);
  const q = wb('Smith, 2010, -0.22, 0.11\n' + WB.replace('# logOR\nTrial A, -0.22, 0.11\n', ''));
  assert.match(q.el('tile-forest-stat').textContent, /^Pooled/);
  assert.equal(q.el('warn-banner').innerHTML, '');
});
