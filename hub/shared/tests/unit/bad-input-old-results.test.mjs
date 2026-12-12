// Bad input may not leave an earlier analysis on screen or in an export, and no row may be dropped or
// half-read. Found by feeding bad data to every page: multi-outcome-ma threw "singular" on a zero SE and kept
// the previous estimates; workbench kept its tile captions, and pooled whatever rows were left.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

const GOOD = 'Trial 1, -0.30, 0.12, -0.40, 0.15\nTrial 2, -0.22, 0.10, -0.35, 0.12\nTrial 3, -0.45, 0.18, NA, NA\nTrial 4, -0.18, 0.09, -0.28, 0.11';
function mo() {
  const p = loadPage('multi-outcome-ma/index.html', { shared: ['shared/ma-core.js', 'shared/multi-outcome-ma.js'] });
  const run = (src, rho = '0.5') => {
    p.el('src').value = src; p.el('f-rho-within').value = rho; p.fire('btn-run');
    return { summary: text(p.el('bivariate-summary').innerHTML), compare: p.el('qs:#compare-table tbody').innerHTML,
      sigma: p.el('qs:#sigma-table tbody').innerHTML, out: p.ctx.__almLastMultiOutcome() };
  };
  return run;
}

const BAD = [
  ['zero SE', GOOD.replace('0.12, -0.40', '0, -0.40'), /Line 1: se1 must be positive/],
  ['negative SE', GOOD.replace('-0.28, 0.11', '-0.28, -0.11'), /Line 4: se2 must be positive/],
  ['part-number', GOOD.replace('0.10,', '0.10x,'), /Line 2: se1 must be a complete number/],
  ['decimal comma (6 fields)', GOOD.replace('-0.22', '-0,22'), /Line 2: need exactly 5 fields/],
  ['missing field', GOOD.replace(', 0.12\n', '\n'), /Line 2: need exactly 5 fields/],
  ['effect without SE', GOOD.replace('NA, NA', '-0.5, NA'), /Line 3: give both y2 and se2/],
  ['overflow', GOOD.replace('-0.30', '1e999'), /Line 1: y1 must be a complete number/],
  ['empty', '', /Need ≥ 2 studies/],
  ['one outcome 2', GOOD.replace('-0.35, 0.12', 'NA, NA').replace('-0.28, 0.11', 'NA, NA'), /reporting outcome 2/],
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
  for (const rho of ['1', '-1', '1.5', '', 'x']) { const r = run(GOOD, rho); assert.match(r.summary, /ρ_within must be/); assert.equal(r.out, null); }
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
for (const [name, data, message] of [
  ['empty', '', null], ['comments only', '# a\n# b', null],
  ['a bad first row', WB.replace('-0.22', '-0.2l'), /Line 2: estimate and SE must be complete finite numbers/],
  ['trailing junk', WB.replace('0.19', '0.19x'), /Line 4: estimate and SE/],
  ['zero SE', WB.replace('0.14', '0'), /Line 3: SE must be positive/],
  ['one short row', WB + '\nTrial E', /Line 6: need label, estimate, SE/],
  ['values beyond floating point', WB.replace(/(\d\.\d+)/g, '$1e200'), /SE must be positive and numerically representable/],
]) {
  test(`workbench: ${name} leaves no earlier result and pools no subset`, () => {
    const p = wb(data);
    for (const id of STATS) assert.equal(p.el(id).textContent, '', id);
    for (const id of ['tile-forest', 'tile-funnel', 'tile-het', 'tile-tsa']) assert.equal(p.el(id).innerHTML, '', id);
    assert.match(p.el('headline').innerHTML, /at least 2 studies/);
    if (message) { assert.match(p.el('warn-banner').innerHTML, message); assert.match(p.el('warn-banner').innerHTML, /Analysis blocked/); }
  });
}
test('workbench: a header row is skipped and does not change the result', () => {
  const a = wb(WB + '\n').el('headline').innerHTML;
  assert.equal(wb('Study, logOR, SE\n' + WB).el('headline').innerHTML, a);
});

// A first study whose numbers are missing markers (NA, NR, "not reported") is a study, not a header.
for (const mark of ['NA', 'NR', 'n/a', '"NA"', 'not reported', '.', '-']) {
  test(`workbench: a first study with ${mark} is refused by line, not skipped as a header`, () => {
    const p = wb(`Trial X, ${mark}, ${mark}\n` + WB.replace('# logOR\n', ''));
    for (const id of STATS) assert.equal(p.el(id).textContent, '', id);
    assert.match(p.el('warn-banner').innerHTML, /Line 1: /);
    assert.match(p.el('warn-banner').innerHTML, /Analysis blocked/);
  });
  test(`multi-outcome-ma: a first study with ${mark} is refused by line, not skipped as a header`, () => {
    const run = mo(); run(GOOD);
    const r = run(`Trial X, ${mark}, ${mark}, ${mark}, ${mark}\n` + GOOD);
    assert.match(r.summary, /Line 1: /); assert.equal(r.out, null);
  });
}
