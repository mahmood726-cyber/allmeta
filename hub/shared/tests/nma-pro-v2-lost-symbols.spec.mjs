// NMA Pro: symbols lost in an old encoding step were printed as "?"; a significant result and a failed check both read "?".
import { test, expect } from '@playwright/test';

test('significance, check status and leave-one-out headings are readable', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const r = await page.evaluate(async () => {
    const mk = (name, treatment1, events1, n1, treatment2, events2, n2) => ({ name, treatment1, events1, n1, treatment2, events2, n2, year: 2000, rob: 'low' });
    const studies = [mk('s1', 'P', 60, 200, 'A', 25, 200), mk('s2', 'P', 58, 210, 'A', 28, 205), mk('s3', 'P', 40, 180, 'B', 38, 182), mk('s4', 'A', 20, 150, 'B', 35, 150), mk('s5', 'P', 30, 150, 'B', 29, 149)];
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'OR', reference: 'P', studies };
    BenchmarkDatasets.loadDataset('t');
    await runAnalysis();
    renderStudyTable();
    const results = [...document.querySelectorAll('#panel-results tr')].map(tr => [...tr.cells].map(c => c.textContent.trim()));
    await runLeaveOneOut();
    updateGuardianPanel({ healthScore: 50, integrityScore: 50, evidenceScore: 50, riskScore: 50, recommendations: [], checks: [{ status: 'pass', message: 'a' }, { status: 'fail', message: 'b' }] });
    return {
      a: results.find(x => x[0] === 'A' && x.length >= 5), b: results.find(x => x[0] === 'B' && x.length >= 5),
      icons: [...document.querySelectorAll('.validation-item__icon')].map(e => e.textContent),
      remove: document.querySelector('#studyTableBody button').textContent,
      heads: [...document.querySelectorAll('#panel-sensitivity th')].map(e => e.textContent).join('|')
    };
  });
  expect(r.a.at(-1)).toBe('Yes');
  expect(r.b.at(-1)).toBe('—');
  expect(r.icons).toEqual(['✓', '✗']);
  expect(r.remove).toBe('✕');
  expect(r.heads).toContain('Δτ²');
  expect(r.heads).not.toContain('?');
});
