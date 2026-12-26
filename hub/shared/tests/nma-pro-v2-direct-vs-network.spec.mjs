// NMA Pro, Advanced > Direct vs Network. Reference: netmeta 3.4-0, REML, netsplit()$compare.random p = 0.04727195.
import { test, expect } from '@playwright/test';

const run = async (page, rows) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  await page.evaluate(async rows => {
    const studies = rows.map(([name, treatment1, events1, n1, treatment2, events2, n2]) => ({ name, treatment1, events1, n1, treatment2, events2, n2, year: 2000, rob: 'low' }));
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'OR', reference: 'P', studies };
    BenchmarkDatasets.loadDataset('t');
    document.getElementById('smallStudyCorrectionSelect').value = 'none';
    await runAnalysis();
    document.getElementById('runDirectVsNetBtn').click();
  }, rows);
  const box = page.locator('#advancedResultsContainer');
  await expect(box).toContainText('Direct vs Network Evidence Comparison');
  return { text: await box.innerText().catch(() => '') || await box.textContent(), cells: await box.locator('tbody tr').evaluateAll(t => t.map(r => [...r.cells].map(c => c.textContent))) };
};
const loop = [['t1', 'P', 60, 200, 'A', 36, 200], ['t2', 'P', 62, 210, 'A', 38, 205], ['t3', 'P', 58, 200, 'B', 35, 200], ['t4', 'P', 64, 210, 'B', 38, 205], ['t5', 'A', 40, 200, 'B', 62, 200], ['t6', 'A', 41, 210, 'B', 60, 205]];

test('an inconsistent loop is flagged, with the netsplit p-value', async ({ page }) => {
  const r = await run(page, loop);
  expect(r.cells.map(c => c[4])).toEqual(['0.0473', '0.0473', '0.0473']);
  expect(r.cells.map(c => c[5])).toEqual(['Disagree', 'Disagree', 'Disagree']);
  expect(r.text).not.toContain('good coherence');
});

test('without indirect evidence agreement is not claimed', async ({ page }) => {
  const r = await run(page, loop.slice(0, 4));
  expect(r.cells.map(c => c[5])).toEqual(['Not testable', 'Not testable']);
  expect(r.text).toContain('cannot be tested');
});
