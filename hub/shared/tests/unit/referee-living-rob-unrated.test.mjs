// A study with no RoB rating dated on or before a snapshot is pooled at full weight, i.e. as if rated low.
// The page did not say so. It now names each such study; the pooled numbers are unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadPage } from './helpers/page-vm.mjs';

const M = createRequire(import.meta.url)('../../../../shared/living-rob-pool.js');
const row = (yi, rob_history) => ({ yi, vi: 0.04, published_date: '2020-01-01', rob_history });
const HIGH = [{ date: '2020-01-01', rob: 'high' }];

test('engine: lists a study with an empty history and one first rated after the snapshot', () => {
  const rows = [row(-0.5, HIGH), row(-0.1, []), row(0.2, [{ date: '2022-01-01', rob: 'high' }])];
  const [a, b] = M.poolOverTime(rows, ['2021-01-01', '2023-01-01']);
  assert.deepEqual(a.unrated, [2, 3]);
  assert.deepEqual(b.unrated, [2]);
  const asLow = M.poolOverTime(rows.map(r => ({ ...r, rob_history: r.rob_history.length && r.yi === -0.5 ? HIGH : [{ date: '2020-01-01', rob: 'low' }] })), ['2021-01-01'])[0];
  assert.equal(a.mu, asLow.mu, 'unrated = rated low, numerically');
});

function page(src, snaps = '') {
  const p = loadPage('living-rob-pool/index.html', { shared: ['shared/ma-core.js', 'shared/living-rob-pool.js'] });
  p.el('src').value = src; p.el('f-snaps').value = snaps; p.fire('btn-run');
  return p;
}
const HEAD = 'yi,vi,published_date,rob_history\n';

test('page: names the snapshot and the studies', () => {
  const p = page(HEAD + '-0.5,0.04,2020-01-01,2020-01-01|high\n-0.1,0.04,2020-01-01,\n0.2,0.04,2020-01-01,2022-01-01|high', '2021-01-01, 2023-01-01');
  assert.match(p.el('rob-unrated').textContent, /as if rated low: 2021-01-01 \(study 2, 3\); 2023-01-01 \(study 2\)/);
});

test('page: says nothing when every study is rated, and clears an earlier note', () => {
  const p = page(HEAD + '-0.5,0.04,2020-01-01,\n-0.1,0.04,2020-01-01,', '2021-01-01');
  assert.match(p.el('rob-unrated').textContent, /study 1, 2/);
  p.el('src').value = HEAD + '-0.5,0.04,2020-01-01,2020-01-01|high\n-0.1,0.04,2020-01-01,2020-01-01|low';
  p.fire('btn-run');
  assert.equal(p.el('rob-unrated').textContent, '');
});
