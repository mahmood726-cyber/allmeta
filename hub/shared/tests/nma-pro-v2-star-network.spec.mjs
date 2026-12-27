// NMA Pro: in a star network no comparison has direct and indirect evidence, so inconsistency cannot be tested.
import { test, expect } from '@playwright/test';

test('a star network is not reported as inconsistent, nor as consistent', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const r = await page.evaluate(async () => {
    const studies = [['s1', 12, 100, 'A', 8, 100], ['s2', 20, 150, 'A', 11, 148], ['s3', 15, 120, 'B', 9, 118], ['s4', 30, 200, 'B', 14, 205], ['s6', 18, 130, 'C', 16, 128]]
      .map(([name, events1, n1, treatment2, events2, n2]) => ({ name, treatment1: 'P', events1, n1, treatment2, events2, n2, year: 2000, rob: 'low' }));
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'OR', reference: 'P', studies };
    BenchmarkDatasets.loadDataset('t');
    await runAnalysis();
    document.getElementById('runRobustnessBtn').click();
    await new Promise(done => { const t = setInterval(() => { if (/Consistency \(Node/.test(document.getElementById('panel-results').innerText)) { clearInterval(t); done(); } }, 100); });
    // the HTML report of the Export tab
    let blob; const make = URL.createObjectURL; URL.createObjectURL = b => { blob = b; return make.call(URL, b); };
    generateReport();
    URL.createObjectURL = make;
    return {
      report: blob ? await blob.text() : '',
      p: AppState.results.consistency.map(c => c.pValue),
      text: ManuscriptTextGenerator.generate(AppState.results, AppState.ranking, AppState.studies).fullText,
      check: [...document.querySelectorAll('#panel-results tr')].find(tr => tr.textContent.startsWith('Consistency (Node')).textContent,
      tab: document.getElementById('nodeSplitOuterContainer').textContent
    };
  });
  expect(r.p).toEqual([null, null, null]);            // netsplit in R: indirect, difference and p are NA
  expect(r.text).toContain('Inconsistency could not be tested');
  expect(r.text).not.toContain('potential inconsistency');
  expect(r.check).toContain('Not testable');
  expect(r.tab).toContain('cannot be tested');
  expect(r.report).toContain('Consistency diagnostics indicate that inconsistency could not be tested');
  expect(r.report).not.toContain('no statistically significant local inconsistency');
});
