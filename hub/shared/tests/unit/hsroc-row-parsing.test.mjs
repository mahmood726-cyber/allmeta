// hsroc study rows: a row that cannot be read must be reported, never dropped in silence or read as other counts.
// R 4.6.0 / mada 0.5.12, reitsma(method = "ml") on the six readable example rows (without Smith 2018):
//   sensitivity 0.8070845, specificity 0.8806251.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

const ROWS = ['Smith 2018, 80, 40, 20, 160', 'Jones 2019, 95, 5, 5, 95', 'Khan 2020, 60, 30, 40, 170',
  'Lee 2021, 88, 12, 12, 88', 'Park 2022, 70, 50, 30, 150', 'Garcia 2022, 92, 8, 8, 192', 'Ahmed 2023, 55, 45, 45, 155'];
function run(data) {
  const p = loadPage('hsroc/index.html', { shared: ['shared/dta-bivariate.js'], pick: s => s.includes('"hsroc-v1"') });
  p.ctx.__almRestore({ data, title: 't' });
  return { banner: p.el('warn-banner').textContent, res: p.ctx.__almResults(), table: text(p.el('per-study-wrap').innerHTML) };
}
const withRow = (i, row) => ROWS.map((r, j) => (j === i ? row : r)).join('\n');

for (const bad of ['Smith 2018, NA, 40, 20, 160', 'Smith 2018, 80, 4O, 20, 160', 'Smith 2018, -80, 40, 20, 160', 'Smith 2018, NA, NA, NA, NA', 'Smith 2018, , , , ']) {
  test(`hsroc: an unreadable FIRST row is reported: ${bad}`, () => {
    const r = run(withRow(0, bad));
    assert.equal(r.res.k, 6);
    assert.match(r.banner, /Line 1/);
    assert.ok(Math.abs(r.res.pool_se - 0.8070845) < 2e-6 && Math.abs(r.res.pool_sp - 0.8806251) < 2e-6, JSON.stringify([r.res.pool_se, r.res.pool_sp]));
  });
}

test('hsroc: a label that starts with a year is not read as a count when a cell is missing', () => {
  const r = run(withRow(2, '2020 Khan, 60, 30, 40'));        // TN missing: main reads TP = 2020
  assert.equal(r.res.k, 6);
  assert.match(r.banner, /Line 3/);
});

for (const bad of ['Jones 2019, 95%, 5, 5, 95', 'Jones 2019, 95/100, 5, 5, 95', 'Jones 2019, 95 of 100, 5, 5, 95'])
  test(`hsroc: text after a number is not read as the number: ${bad}`, () => {
    const r = run(withRow(1, bad));
    assert.equal(r.res.k, 6);
    assert.match(r.banner, /Line 2/);
  });

for (const head of ['study, TP, FP, FN, TN', 'label, tp, fp, fn, tn', 'TP,FP,FN,TN', '"study","TP","FP","FN","TN"', 'Author, True pos, False pos, False neg, True neg'])
  test(`hsroc: a column header is still skipped without a warning: ${head}`, () => {
    const r = run('# comment\n' + head + '\n' + ROWS.join('\n'));
    assert.equal(r.res.k, 7);
    assert.equal(r.banner, '');
  });

test('hsroc: valid rows, unlabelled rows and tabs read as before', () => {
  assert.equal(run(ROWS.join('\n')).res.k, 7);
  const r = run('80,40,20,160\n' + ROWS.slice(1).join('\n').replace(/, /g, '\t'));
  assert.equal(r.res.k, 7);
  assert.equal(r.banner, '');
});
