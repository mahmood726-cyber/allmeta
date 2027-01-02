// Test bench from the audit of the R package meta (register rows 38, 70, 71, 72, 106): study selection and ordering.
//   38  sorting by a data column follows the wrong studies when the subset is numeric and not increasing
//   70/71  a missing value in a logical subset/exclude stops with "missing value where TRUE/FALSE needed"
//   72  an out-of-range study number stops with an unrelated "replacement has 20 rows" message
//   106 a logical subset/exclude shorter than the data is silently recycled
// meta 8.3-0 (webR, R 4.5.1) shows all five on the register's data (values kept in the fixture, keys meta_row*).
// Page analogue: cumulative-subgroup, "extended analysis" panel (AlmCsx): an `exclude` column (0/1/empty) and an
// `order` column. Reference (fixtures/meta-bench-E-inputs-exclude-order.json, made by
// meta-bench-E-inputs-exclude-order.R): metagen(method.tau = "DL") on a data frame that was cut and ordered by hand,
// never through subset=/exclude=/sortvar=. This pins that the page does not show these specific faults on the
// tested inputs; it is not a general proof.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const html = readFileSync(new URL('cumulative-subgroup/index.html', root), 'utf8');
const ctx = vm.createContext({ console });
ctx.window = ctx; ctx.globalThis = ctx;
ctx.AlmMaCore = require('../../../../shared/ma-core.js');
vm.runInContext(html.match(/<script id="csx-engine">([\s\S]*?)<\/script>/)[1], ctx);
const C0 = ctx.AlmCsx;
// results come from another realm: copy them so deepEqual compares plain values
const C = { analyze: (t, s) => JSON.parse(JSON.stringify(C0.analyze(t, s))) };
const REF = JSON.parse(readFileSync(new URL('../fixtures/meta-bench-E-inputs-exclude-order.json', import.meta.url), 'utf8'));
const K = REF.y.length;
const table = (excl, cols = ['label', 'est', 'se', 'group', 'order', 'exclude']) => cols.join(',') + '\n' + REF.y.map((y, i) => cols.map((c) =>
  c === 'label' ? REF.study[i] : c === 'est' ? y : c === 'se' ? REF.se[i] : c === 'group' ? REF.g[i] : c === 'order' ? REF.x[i] : (excl.includes(i + 1) ? '1' : (i % 2 ? '0' : ''))).join(',')).join('\n') + '\n';
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-10 * Math.max(1, Math.abs(b)), `${what}: page ${a} vs R ${b}`);
const refuses = (text, settings, re) => assert.throws(() => C.analyze(text, settings), re);
const CUM = { format: 'se', view: 'cumulative', order: 'custom', method: 'DL' };

test('fixture: meta 8.3-0 shows register rows 38, 70, 71, 72 and 106 on these data', () => {
  assert.equal(REF.meta, '8.3.0');
  assert.notDeepEqual(REF.meta_row38_order, REF.meta_row38_correct);
  assert.match(REF.meta_row70, /TRUE\/FALSE/); assert.match(REF.meta_row71, /TRUE\/FALSE/);
  assert.match(REF.meta_row72, /replacement has 20 rows/);
  assert.equal(REF.meta_row106_k_subset, 5); assert.equal(REF.meta_row106_k_exclude, 4);
});

test('row 38: cumulative steps follow the order key of the retained studies, whatever is excluded', () => {
  for (const c of REF.cumulative) {
    const r = C.analyze(table(c.exclude), { ...CUM, desc: c.desc });
    assert.deepEqual(Array.from(r.excluded), c.exclude.map((i) => i - 1));
    assert.deepEqual(r.steps.map((s) => s.label), c.labels, `exclude ${c.exclude}`);
    r.steps.forEach((s, j) => {
      assert.equal(s.k, j + 1);
      near(s.est, c.te[j], `exclude ${c.exclude} step ${j + 1} estimate`);
      near(s.se, c.se[j], `exclude ${c.exclude} step ${j + 1} SE`);
      near(s.tau2, c.tau2[j], `exclude ${c.exclude} step ${j + 1} tau2`);
    });
    // the same analysis with the excluded rows deleted from the table gives the same steps, to the last bit
    const cols = ['label', 'est', 'se', 'group', 'order'];
    const cut = cols.join(',') + '\n' + REF.y.map((y, i) => [REF.study[i], y, REF.se[i], REF.g[i], REF.x[i]].join(',')).filter((_, i) => !c.exclude.includes(i + 1)).join('\n');
    const d = C.analyze(cut, { ...CUM, desc: c.desc });
    assert.deepEqual(d.steps.map((s) => [s.label, s.k, s.est, s.se, s.tau2, s.Q]), r.steps.map((s) => [s.label, s.k, s.est, s.se, s.tau2, s.Q]));
  }
});

test('subgroup view: excluded rows leave every group and the overall result as if they had been deleted', () => {
  for (const c of REF.subgroup) {
    const r = C.analyze(table(c.exclude), { format: 'se', view: 'subgroup', method: 'DL' });
    assert.deepEqual(r.groups.map((g) => g.label), c.groups);
    r.groups.forEach((g, j) => { assert.equal(g.k, c.k[j]); near(g.est, c.te[j], `exclude ${c.exclude} group ${g.label}`); near(g.se, c.se[j], `group ${g.label} SE`); });
    near(r.overall.est, c.overall_te[0], 'overall'); near(r.overall.se, c.overall_se[0], 'overall SE');
    assert.equal(r.overall.k, K - c.exclude.length);
  }
});

test('rows 70, 71: a missing or non 0/1 value in the exclude column is refused with its row, not guessed', () => {
  for (const v of ['NA', 'TRUE', 'FALSE', 'true', 'yes', '2', '-1', '1.0', 'x', '0;1']) {
    const text = table([]).split('\n').map((l, i) => (i === 3 ? l.replace(/,[^,]*$/, ',' + v) : l)).join('\n');
    refuses(text, CUM, /^Error: Row 3: exclude must be 0, 1 or empty\.$/);
  }
});

test('row 106: a short row or a short exclude column is refused; nothing is recycled', () => {
  const lines = table([5]).trimEnd().split('\n');
  refuses(lines.map((l, i) => (i === 4 ? l.replace(/,[^,]*$/, '') : l)).join('\n'), CUM, /Row 4: expected 6 fields, found 5\./);
  // header without an exclude column but a row carrying one more field
  const noEx = table([], ['label', 'est', 'se', 'group', 'order']).trimEnd().split('\n');
  refuses(noEx.map((l, i) => (i === 2 ? l + ',1' : l)).join('\n'), CUM, /Row 2: expected 5 fields, found 6\./);
});

test('row 72 and neighbours: impossible selections give a message about the selection', () => {
  refuses(table([1, 2, 3, 4, 5, 6, 7, 8]), CUM, /Fewer than 2 rows remain after exclusion\./);
  refuses(table([1, 2, 3, 4, 5, 6, 7, 8, 9]), CUM, /Fewer than 2 rows remain after exclusion\./);
  // a retained row without an order value is named; an excluded row may lack one
  const blankOrder = (row) => table([5]).split('\n').map((l, i) => { if (i !== row) return l; const f = l.split(','); f[4] = ''; return f.join(','); }).join('\n');
  refuses(blankOrder(4), CUM, /Row 4: no order value for the chosen order\./);
  assert.equal(C.analyze(blankOrder(5), CUM).steps.length, K - 1);
  refuses(table([5]).replace(',' + REF.x[2] + ',', ',NA,'), CUM, /Row 3: order is not a finite number \('NA'\)\./);
  // subgroup view after exclusion leaves one group only
  refuses(table([4, 5, 6, 7, 8, 9]), { format: 'se', view: 'subgroup', method: 'DL' }, /at least two groups among the retained rows/);
});

test('reordering the rows of the table changes neither the steps nor which study each belongs to', () => {
  const c = REF.cumulative[1];
  const lines = table(c.exclude).trimEnd().split('\n'), head = lines[0], body = lines.slice(1);
  let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const base = C.analyze(table(c.exclude), CUM).steps.map((s) => [s.label, s.k, s.est, s.se]);
  for (let t = 0; t < 50; t++) {
    const p = body.map((l) => [rnd(), l]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const r = C.analyze(head + '\n' + p.join('\n'), CUM);
    assert.deepEqual(r.steps.map((s) => s.label), c.labels);
    r.steps.forEach((s, j) => { near(s.est, base[j][2], 'permuted est'); near(s.se, base[j][3], 'permuted SE'); });
  }
});
