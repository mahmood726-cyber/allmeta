// NMA Pro, Sensitivity tab: E-value of the confidence interval (VanderWeele & Ding 2017).
import { test, expect } from '@playwright/test';

const rows = [['s1', 'P', 12, 100, 'A', 8, 100], ['s2', 'P', 20, 150, 'A', 11, 148], ['s3', 'P', 15, 120, 'B', 9, 118], ['s4', 'P', 30, 200, 'B', 14, 205],
  ['s5', 'A', 10, 90, 'B', 9, 95], ['s6', 'P', 18, 130, 'C', 16, 128], ['s7', 'B', 7, 80, 'C', 12, 85], ['s8', 'A', 14, 110, 'C', 13, 112]];

test('the interval E-value uses the limit nearer to no effect, and is 1 when the interval includes no effect', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const shown = await page.evaluate(async rows => {
    const studies = rows.map(([name, treatment1, events1, n1, treatment2, events2, n2]) => ({ name, treatment1, events1, n1, treatment2, events2, n2, year: 2000, rob: 'low' }));
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'OR', reference: 'P', studies };
    BenchmarkDatasets.loadDataset('t');
    document.getElementById('smallStudyCorrectionSelect').value = 'none';
    await runAnalysis();
    return Object.fromEntries([...document.querySelectorAll('#evalueContainer tbody tr')].map(tr => [tr.cells[0].textContent, [...tr.cells].slice(1, 3).map(c => c.textContent)]));
  }, rows);
  // netmeta: A 0.630 [0.394; 1.009], B 0.474 [0.303; 0.740], C 0.746 [0.444; 1.253]
  // R: e <- function(rr) { r <- max(rr, 1 / rr); r + sqrt(r * (r - 1)) }
  // main showed 4.51, 6.05 and 3.93 for the intervals, larger than the E-values of the estimates
  expect(shown).toEqual({ A: ['2.55', '1.00'], B: ['3.64', '2.04'], C: ['2.01', '1.00'] });

  const other = await page.evaluate(() => {
    const res = { effects: { effects: { X: { estimate: -0.5, ci_lower: -0.892, ci_upper: -0.108, se: 0.2 } } } };
    const run = (sm, studies) => EValues.analyzeAll(res, 'P', sm, studies);
    return { smd: run('SMD'), md: run('MD'), common: run('OR', [{ events1: 40, n1: 100, events2: 50, n2: 100 }]) };
  });
  // EValue formulas: SMD exp(0.91 d), limits exp(0.91 d +/- 1.78 se); OR with a common outcome sqrt(OR)
  expect(other.smd.rows[0].eValue).toBeCloseTo(2.52914, 4);
  expect(other.smd.rows[0].eValueCI).toBeCloseTo(1.44303, 4);
  expect(other.common.rows[0].eValue).toBeCloseTo(1.88793, 4);
  expect(other.md.rows).toEqual([]);
  expect(other.md.note).toMatch(/not defined for MD/);
});
