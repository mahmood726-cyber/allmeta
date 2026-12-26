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

test('hsroc: valid rows, tabs and semicolons read as before, without a warning', () => {
  for (const d of [ROWS.join('\n'), ROWS.join('\n').replace(/, /g, '\t'), ROWS.join('\n').replace(/, /g, ';')]) {
    const r = run(d);
    assert.equal(r.res.k, 7);
    assert.equal(r.banner, '');
  }
});

// A row that is not a label plus four whole numbers keeps its reading (the last four values), with a warning that names it.
const counts = r => [r.TP, r.FP, r.FN, r.TN].join('/');
for (const [name, row, read] of [
  ['a trailing year', 'A,90,40,10,60,2019', '40/10/60/2019'],
  ['a thousands comma', 'G,1,200,300,200,900', '200/300/200/900'],
  ['a trailing year, tabs', 'A\t90\t40\t10\t60\t2019', '40/10/60/2019'],
  ['a number label with a count missing', '2020, 60, 30, 40', '2020/60/30/40'],
  ['no label', '80,40,20,160', '80/40/20/160'],
  ['no label, trailing year', '90,40,10,60,2019', '40/10/60/2019'],
  ['1e2', 'A,1e2,40,10,60', '100/40/10/60'],
]) test(`hsroc: suspect row is kept and named: ${name}`, () => {
  const r = run(withRow(1, row)), [tp, fp, fn, tn] = read.split('/');
  assert.equal(r.res.k, 7);
  assert.equal(counts(r.res.rows[1]), read);
  assert.ok(r.banner.startsWith('CHECK THE COUNTS'), r.banner);
  assert.ok(r.banner.includes(`Line 2 ("${row.split(/\s*[,\t]\s*/).join(', ')}"): TP ${tp}, FP ${fp}, FN ${fn}, TN ${tn}`), r.banner);
});

for (const c of ['3.5', '0x10', '0b11', '1e-1', 'Infinity'])
  test(`hsroc: ${c} is not a patient count`, () => {
    const r = run(withRow(1, `Jones 2019, 95, 5, ${c}, 95`));
    assert.equal(r.res.k, 6);
    assert.ok(r.banner.includes(`Line 2 ("Jones 2019, 95, 5, ${c}, 95")`), r.banner);
    assert.match(r.banner, /left out/);
  });

test('hsroc: whole numbers written 80.0, and labels with commas or numbered studies, need no warning', () => {
  const r = run([...ROWS.slice(0, 4), 'Park, J, 70.0, 50, 30, 150', '"Garcia, 2022 (II)", 92, 8, 8, 192', '7, 55, 45, 45, 155'].join('\n'));
  assert.equal(r.res.k, 7);
  assert.equal(r.banner, '');
});

test('hsroc: a header with covariates before the counts keeps working without a warning', () => {
  const r = run('study,year,TP,FP,FN,TN\n' + ROWS.map((x, i) => x.replace(',', ', ' + (2010 + i) + ',')).join('\n'));
  assert.equal(r.res.k, 7);
  assert.equal(counts(r.res.rows[0]), '80/40/20/160');
  assert.equal(r.banner, '');
  const g = run('study,TP,FP,FN,TN\n' + withRow(1, 'G,1,200,300,200,900'));
  assert.match(g.banner, /Line 3 \("G, 1, 200, 300, 200, 900"\)/);
});

for (const head of ['study,TP,FP,FN,TN,year', 'study,TP,FN,FP,TN'])
  test(`hsroc: a header that puts the counts elsewhere is warned about: ${head}`, () => {
    const r = run(head + '\n' + ROWS.join('\n'));
    assert.match(r.banner, /Line 1 \(header\)/);
  });
