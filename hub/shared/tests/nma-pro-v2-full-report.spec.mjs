// NMA Pro, Export tab, "Full HTML Report": the consistency, GRADE and CINeMA tables must hold the results on the screen.
import { test, expect } from '@playwright/test';

const rows = [['s1', 'P', 12, 100, 'A', 8, 100], ['s2', 'P', 20, 150, 'A', 11, 148], ['s3', 'P', 15, 120, 'B', 9, 118], ['s4', 'P', 30, 200, 'B', 14, 205],
  ['s5', 'A', 10, 90, 'B', 9, 95], ['s6', 'P', 18, 130, 'C', 16, 128], ['s7', 'B', 7, 80, 'C', 12, 85], ['s8', 'A', 14, 110, 'C', 13, 112]];

test('direct and indirect effects and the certainty domains are in the report', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const tables = await page.evaluate(async rows => {
    const studies = rows.map(([name, treatment1, events1, n1, treatment2, events2, n2]) => ({ name, treatment1, events1, n1, treatment2, events2, n2, year: 2000, rob: 'low' }));
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'OR', reference: 'P', studies };
    BenchmarkDatasets.loadDataset('t');
    document.getElementById('smallStudyCorrectionSelect').value = 'none';
    await runAnalysis();
    const doc = new DOMParser().parseFromString(FullReportGenerator.generate(), 'text/html');
    const out = {};
    doc.querySelectorAll('h2').forEach(h => {
      const t = h.nextElementSibling;
      if (t?.tagName === 'TABLE') out[h.textContent.replace(/^\d+\. /, '')] = [...t.querySelectorAll('tbody tr')].map(tr => [...tr.cells].map(c => c.textContent));
    });
    return out;
  }, rows);
  // R 4.5.1, netmeta 3.4-0: netsplit(n), OR: direct, indirect, ratio of ORs, p (the report had 0.000, 0.000, log ratio)
  const split = Object.fromEntries(tables['Consistency (Node-Splitting)'].map(r => [r[0], r.slice(1)]));
  expect(split['A vs P']).toEqual(['0.566', '0.751', '0.754', '0.566']);
  expect(split['C vs P']).toEqual(['0.889', '0.620', '1.434', '0.496']);
  for (const name of ['GRADE-NMA Assessment', 'CINeMA Assessment']) {
    expect(tables[name]).toHaveLength(3);
    for (const row of tables[name]) for (const cell of row) expect(cell, `${name}: ${row}`).not.toBe('');
  }
});

test('a three-arm study is one study in the report, not three', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const box = await page.evaluate(async rows => {
    const studies = rows.map(([name, treatment1, events1, n1, treatment2, events2, n2]) => ({ name, treatment1, events1, n1, treatment2, events2, n2, year: 2000, rob: 'low' }));
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'OR', reference: 'P', studies };
    BenchmarkDatasets.loadDataset('t');
    await runAnalysis();
    return new DOMParser().parseFromString(FullReportGenerator.generate(), 'text/html').querySelector('.stat-box').textContent;
  }, [['m1', 'P', 10, 100, 'A', 15, 100], ['m1', 'P', 10, 100, 'B', 20, 100], ['m1', 'A', 15, 100, 'B', 20, 100], ...rows.slice(0, 5)]);
  expect(box).toBe('6Studies');
});
