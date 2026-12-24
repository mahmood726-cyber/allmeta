// A RoB label the bias map does not know used to count as bias 0, i.e. as LOW risk, with no message:
// "High risk", "Some concerns" (the RoB 2 wording), "Serious" (ROBINS-I), "Very high" and any typo
// ("hihg") all escaped their down-weight. Common spellings now map to the right bias, and a label that
// is still not recognised is refused by name instead of being treated as low risk.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const M = createRequire(import.meta.url)('../../../../shared/living-rob-pool.js');

test('standard spellings of the RoB tools map to the same bias as the map keys', () => {
  const want = {
    'Low': 0, 'low risk': 0, 'Low risk of bias': 0,
    'Some concerns': 0.25, 'some_concerns': 0.25, 'Moderate': 0.25, 'Unclear risk': 0.25,
    'High risk': 0.5, 'HIGH': 0.5, 'Serious': 0.5, 'Critical': 0.5,
    'Very high': 0.7, 'very high risk': 0.7, 'no information': 0.25,
  };
  for (const [label, bias] of Object.entries(want)) {
    assert.equal(M.biasFromRob(label), bias, label);
  }
});

const rows = (rob) => [0.1, 0.4, 0.3].map((yi, i) => ({
  yi, vi: 0.04 + 0.01 * i, published_date: '2023-01-01',
  rob_history: [{ date: '2023-01-01', rob: i === 2 ? rob : 'low' }],
}));

test('a high-risk study is down-weighted whichever way the label is written', () => {
  const ref = M.poolOverTime(rows('high'), ['2023-06-01'])[0];
  for (const label of ['High risk', 'high risk', 'High']) {
    const s = M.poolOverTime(rows(label), ['2023-06-01'])[0];
    assert.equal(s.mu, ref.mu, label);
    assert.equal(s.se, ref.se, label);
  }
  const lowRef = M.poolOverTime(rows('low'), ['2023-06-01'])[0];
  assert.notEqual(ref.se, lowRef.se, 'high must differ from low');
});

test('an unrecognised RoB label is refused by name, not treated as low risk', () => {
  assert.throws(() => M.poolOverTime(rows('hihg'), ['2023-06-01']), /study 3.*"hihg".*not a known RoB label/);
  assert.throws(() => M.biasSensitivity(rows('hihg'), '2023-06-01'), /"hihg".*not a known RoB label/);
});

test('a custom bias map defines the labels that are known', () => {
  const biasMap = { alpha: 0, beta: 0.3 };
  const all = (rob) => rows(rob).map((r) => { r.rob_history[0].rob = rob; return r; });
  assert.doesNotThrow(() => M.poolOverTime(all('beta'), ['2023-06-01'], { biasMap }));
  assert.throws(() => M.poolOverTime(all('low'), ['2023-06-01'], { biasMap }), /"low".*not a known RoB label/);
});

test('page reports the unrecognised label instead of pooling it as low risk', () => {
  const p = loadPage('living-rob-pool/index.html', { shared: ['shared/ma-core.js', 'shared/living-rob-pool.js'] });
  const svg = p.el('plot-host');
  svg.insertAdjacentHTML = (_, html) => { svg.innerHTML += html; };
  p.el('src').value = 'yi,vi,published_date,rob_history\n0.1,0.04,2023-01-01,2023-01-01|low\n0.4,0.05,2023-01-01,2023-01-01|hihg\n0.3,0.06,2023-01-01,2023-01-01|low';
  p.el('f-snaps').value = '2023-06-01';
  p.fire('btn-run');
  assert.match(text(p.el('qs:#series tbody').innerHTML), /hihg/);
});
