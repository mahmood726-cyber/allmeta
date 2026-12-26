// IPD-Meta-Pro, Risk of Bias table: RoB 2 rates a result High when any domain is High, so a High domain decides the
// overall even while other domains are empty. The table showed "-" (also in its CSV export) until every domain was filled.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

for (const file of ['ipd-meta-pro.html', 'dev/modules/02_02_advanced-features.js']) {
  const src = readFileSync(new URL('../../../../IPD-Meta-Pro/' + file, import.meta.url), 'utf8');
  const start = src.indexOf('function updateRoBSummary() {'), end = src.indexOf('function updateRoBSummaryChart() {');
  assert.ok(start > 0 && end > start);
  const overall = values => {
    const cell = { textContent: '', style: {} };
    const document = { getElementById: id => id === 'robOverall_0' ? cell : { value: values[Number(id.split('_')[2])] } };
    const run = new Function('APP', 'document', 'createRiskOfBiasAssessment', 'updateRoBSummaryChart', src.slice(start, end) + '\nupdateRoBSummary();');
    run({ results: { studies: [{}] } }, document, () => ({ domains: [1, 2, 3, 4, 5] }), () => {});
    return cell.textContent;
  };
  test(`${file}: all 1,024 combinations of five ratings, empty included`, () => {
    const L = ['low', 'some', 'high', ''];
    for (let i = 0; i < 1024; i++) {
      const v = [0, 1, 2, 3, 4].map(k => L[(i >> (2 * k)) & 3]);
      const want = v.includes('high') ? 'High' : v.includes('') ? '-' : v.includes('some') ? 'Some concerns' : 'Low';
      assert.equal(overall(v), want, v.join(','));
    }
  });
}
