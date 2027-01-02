// Pinning tests, lane D: multi-outcome-nma and cross-design against the class "result depends on the order or
// direction of the rows" (class reported in the 23 Dec audit of gemtc, B01, and of netmeta/meta) and against
// treatment-name prefixes (gemtc B03). On these inputs the pages do not show the fault; the tests keep it so.
// Each test drives the shipped page through its own textarea and Run button (page-vm helper).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

const MO = [['S1', 'A', 'B', -0.30, 0.10, -0.35, 0.12], ['S2', 'A', 'B', -0.25, 0.11, -0.32, 0.13], ['S3', 'A', 'C', -0.45, 0.12, -0.50, 0.15],
  ['S4', 'A', 'C', -0.42, 0.14, -0.48, 0.16], ['S5', 'B', 'C', -0.15, 0.11, -0.18, 0.13], ['S6', 'A', 'B', -0.28, 0.10, 'NA', 'NA'],
  ['S7', 'A', 'B', -0.32, 0.11, -0.38, 0.12], ['S8', 'B', 'C', 'NA', 'NA', -0.16, 0.14]];
function mo(rows, ref = 'A') {
  const p = loadPage('multi-outcome-nma/index.html', { shared: ['shared/multi-outcome-nma.js'], pick: s => s.includes('AlmMultiOutcomeNMA.fit') });
  p.el('src').value = rows.map(r => r.join(', ')).join('\n'); p.el('f-ref').value = ref; p.fire('btn-run');
  return text(p.ctx.document.querySelector('#effects tbody').innerHTML);
}
const neg = v => (v === 'NA' ? v : -v);

test('multi-outcome-nma: row order and row direction do not change the effects table', () => {
  const base = mo(MO);
  assert.match(base, /-?\d+\.\d+/, 'the table has numbers');
  assert.equal(mo(MO.slice().reverse()), base, 'rows reversed');
  assert.equal(mo(MO.map((r, i) => (i % 2 ? r : [r[0], r[2], r[1], neg(r[3]), r[4], neg(r[5]), r[6]]))), base, 'every second row typed the other way round');
});

test('multi-outcome-nma: names that are prefixes of one another give the same numbers as plain names', () => {
  const map = { A: 'Drug', B: 'Drug A', C: 'Drug AB' };
  const num = t => (t.match(/-?\d+\.\d+/g) || []).join(' ');
  assert.equal(num(mo(MO.map(r => [r[0], map[r[1]], map[r[2]], ...r.slice(3)]), 'Drug')), num(mo(MO)));
});

const CD = [['RCT 1', -0.35, 0.020, 'rct'], ['RCT 2', -0.28, 0.025, 'rct'], ['RCT 3', -0.41, 0.018, 'rct'], ['RCT 4', -0.32, 0.030, 'rct'],
  ['Obs A', -0.55, 0.014, 'obs'], ['Obs B', -0.60, 0.010, 'obs'], ['Obs C', -0.48, 0.012, 'obs']];
function cd(rows) {
  const p = loadPage('cross-design/index.html', { shared: ['shared/ma-core.js', 'shared/cross-design.js'] });
  p.el('src').value = rows.map(r => r.join(', ')).join('\n'); p.fire('btn-run');
  return text(p.el('qs:#results tbody').innerHTML);
}

test('cross-design: the order of the studies, and mixing the two designs, does not change the results', () => {
  const base = cd(CD);
  assert.match(base, /-0\.\d+/);
  assert.equal(cd(CD.slice().reverse()), base, 'reversed');
  assert.equal(cd([4, 0, 5, 1, 6, 2, 3].map(i => CD[i])), base, 'interleaved');
});

test('cross-design: a row with a variance of 0, a negative variance or Inf is refused by line, not dropped silently', () => {
  for (const bad of ['0', '-0.01', 'Inf']) {
    const out = cd([...CD, ['Bad', -0.3, bad, 'rct']]);
    assert.match(out, /line 8|Line 8/i, `variance ${bad}: ${out.slice(0, 200)}`);
  }
});
