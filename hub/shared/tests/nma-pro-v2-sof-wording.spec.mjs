// NMA Pro, GRADE tab: the Summary of Findings conclusions must follow from the interval and the certainty.
import { test, expect } from '@playwright/test';

const rows = [['s1', 'P', 12, 100, 'A', 8, 100], ['s2', 'P', 20, 150, 'A', 11, 148], ['s3', 'P', 15, 120, 'B', 9, 118], ['s4', 'P', 30, 200, 'B', 14, 205],
  ['s5', 'A', 10, 90, 'B', 9, 95], ['s6', 'P', 18, 130, 'C', 16, 128], ['s7', 'B', 7, 80, 'C', 12, 85], ['s8', 'A', 14, 110, 'C', 13, 112]];

test('no "little to no difference" for a wide interval; very low certainty is "very uncertain"', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const r = await page.evaluate(async rows => {
    const studies = rows.map(([name, treatment1, events1, n1, treatment2, events2, n2]) => ({ name, treatment1, events1, n1, treatment2, events2, n2, year: 2000, rob: 'low' }));
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'OR', reference: 'P', direction: 'lower', studies };
    BenchmarkDatasets.loadDataset('t');
    document.getElementById('smallStudyCorrectionSelect').value = 'none';
    await runAnalysis();
    const read = () => { document.getElementById('genSoFBtn').click(); return Object.fromEntries([...document.querySelectorAll('#sofTable tbody tr')].map(tr => [tr.cells[0].textContent, tr.cells[5].textContent])); };
    const out = { shown: read(), pubBias: AppState.gradeResults.assessments.map(a => a.domains.pubBias.concern) };
    AppState.cinemaResults.assessments.forEach(a => { a.overall = 'very-low'; });
    out.veryLow = read()['B vs P'];
    AppState.cinemaResults.assessments.forEach(a => { a.overall = 'high'; });
    Object.assign(AppState.results.effects.effects.A, { estimate: 0.01, ci_lower: -0.05, ci_upper: 0.07, pValue: 0.75 });
    out.equal = read()['A vs P'];
    return out;
  }, rows);
  // A: OR 0.63 (0.39 to 1.01), low certainty. Main: "A may result in little to no difference compared to P".
  expect(r.shown['A vs P']).toMatch(/^It is not clear whether A differs from P/);
  expect(r.shown['C vs P']).toMatch(/^It is not clear whether C differs from P/);
  expect(r.shown['B vs P']).toBe('B may improve outcomes compared to P');
  expect(r.veryLow).toMatch(/^The evidence is very uncertain/);
  expect(r.equal).toBe('A results in little to no difference compared to P');
  expect(new Set(r.pubBias)).toEqual(new Set(['Not assessed']));
});
