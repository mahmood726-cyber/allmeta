// living-rob-pool: an unrecognised RoB label must be refused by name, never pooled as "low risk".
//
// Fault (break-test lane B9, lrp.cjs): biasFromRob() returned 0 (full weight) for any label not literally
// in the map, silently. "Some concerns" (the exact RoB 2 wording) got 0 while "some" got 0.25; "High risk",
// "Serious", "Very high" and typos like "hihg" all got 0, so a study rated high risk was pooled at full weight.
// Labels are now compared in one canonical form (trim, lower-case, spaces/underscores/hyphens collapsed, a
// trailing "risk" / "risk of bias" dropped), the plain synonyms are mapped, and anything else is refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadPage, text } from './helpers/page-vm.mjs';

const M = createRequire(import.meta.url)('../../../../shared/living-rob-pool.js');
const rows = (rob) => [0, 2, 10].map((yi, i) => ({
  yi, vi: 1, published_date: '2023-01-01',
  rob_history: i === 2 ? [{ date: '2023-01-01', rob }] : [],
}));

test('exact RoB 2 / ROBINS wording and plain synonyms map to the entries they mean', () => {
  const expect = {
    'Low': 0, 'low risk': 0, 'Low risk of bias': 0,
    'Some concerns': 0.25, 'some concerns': 0.25, 'some_concerns': 0.25, 'SOME-CONCERNS': 0.25, 'some': 0.25,
    'Moderate': 0.25, 'Unclear risk': 0.25, 'no info': 0.25,
    'High': 0.5, 'High risk': 0.5, 'high risk of bias': 0.5, 'Serious': 0.5, 'Critical': 0.5,
    'Very high': 0.7, 'very-high': 0.7, 'Very high risk': 0.7, '  Very   High ': 0.7,
  };
  for (const [label, bias] of Object.entries(expect)) assert.equal(M.biasFromRob(label), bias, label);
});

test('labels the validation uses are unchanged (low / some / high)', () => {
  assert.equal(M.biasFromRob('low'), 0);
  assert.equal(M.biasFromRob('some'), 0.25);
  assert.equal(M.biasFromRob('high'), 0.5);
  for (const [k, v] of Object.entries({ low: 0, some: 0.25, 'some-concerns': 0.25, moderate: 0.25, high: 0.5, critical: 0.5,
    'very-high': 0.7, unclear: 0.25, 'no-info': 0.25 })) assert.equal(M.DEFAULT_BIAS_MAP[k], v, k);
});

test('"Some concerns" is down-weighted exactly like "some-concerns", not pooled as low risk', () => {
  const a = M.poolOverTime(rows('Some concerns'), ['2023-06-01'])[0];
  const b = M.poolOverTime(rows('some-concerns'), ['2023-06-01'])[0];
  const lowRisk = M.poolOverTime(rows('low'), ['2023-06-01'])[0];
  assert.equal(a.mu, b.mu);
  assert.notEqual(a.mu, lowRisk.mu);
  assert.equal(a.detail.find(d => d.rob).bias, 0.25);
});

for (const bad of ['hihg', 'ok', '', 'unknown-risk', null, undefined, 3]) {
  test(`unrecognised label ${JSON.stringify(bad)} is refused by name, not weighted as low risk`, () => {
    assert.throws(() => M.biasFromRob(bad), /not recognised/);
    assert.throws(() => M.poolOverTime(rows(bad), ['2023-06-01']), error => {
      assert.match(error.message, /study 3/);
      assert.match(error.message, /RoB label/);
      assert.match(error.message, /not recognised/);
      assert.ok(error.message.includes(`"${bad}"`), error.message);
      return true;
    });
    assert.throws(() => M.biasSensitivity(rows(bad), '2023-06-01'), /study 3.*not recognised/);
  });
}

test('every unrecognised label is listed, and a custom bias map is honoured', () => {
  const input = rows('hihg');
  input[0].rob_history = [{ date: '2023-01-01', rob: 'meh' }];
  assert.throws(() => M.poolOverTime(input, ['2023-06-01']), /study 1.*"meh".*study 3.*"hihg"/);
  const map = { 'Fine': 0, 'Dodgy Study': 0.6 };
  const custom = rows('dodgy_study');
  const s = M.poolOverTime(custom, ['2023-06-01'], { biasMap: map })[0];
  assert.equal(s.detail.find(d => d.rob).bias, 0.6);
  assert.throws(() => M.poolOverTime(rows('high'), ['2023-06-01'], { biasMap: map }), /study 3.*"high".*not recognised/);
});

test('page names the unrecognised label and does not chart', () => {
  const p = loadPage('living-rob-pool/index.html', {
    shared: ['shared/ma-core.js', 'shared/living-rob-pool.js'],
  });
  p.el('src').value = 'yi,vi,published_date,rob_history\n0,1,2023-01-01,\n2,1,2023-01-01,\n10,1,2023-01-01,2023-01-01|hihg';
  p.el('f-snaps').value = '2023-06-01';
  p.fire('btn-run');
  assert.match(text(p.el('qs:#series tbody').innerHTML), /Not pooled:.*study 3.*"hihg".*not recognised/);
  assert.equal(p.el('plot-host').innerHTML, '');
});
