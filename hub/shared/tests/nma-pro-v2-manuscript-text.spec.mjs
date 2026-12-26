// NMA Pro, Results tab: the generated Methods and Results text must not claim what was not done.
import { test, expect } from '@playwright/test';

test('manuscript text: reference first, multi-arm studies counted once, no claims about work not done', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  const r = await page.evaluate(async () => {
    // every treatment is worse than P; T1 has three arms (three rows); one study has no risk-of-bias rating
    const rows = [['T1', 'P', 10, 100, 'A', 15, 100, 'low'], ['T1', 'P', 10, 100, 'B', 20, 100, 'low'], ['T1', 'A', 15, 100, 'B', 20, 100, 'low'],
      ['s2', 'P', 12, 150, 'A', 20, 150, 'high'], ['s3', 'P', 9, 120, 'B', 21, 118, ''], ['s4', 'A', 10, 90, 'B', 14, 95, 'some']];
    const studies = rows.map(([name, treatment1, events1, n1, treatment2, events2, n2, rob]) => ({ name, treatment1, events1, n1, treatment2, events2, n2, year: 2000, rob }));
    BenchmarkDatasets.datasets.t = { name: 't', description: '', effectMeasure: 'OR', reference: 'P', studies };
    BenchmarkDatasets.loadDataset('t');
    await runAnalysis();
    return {
      best: AppState.ranking[0].treatment,
      results: ManuscriptTextGenerator.generate(AppState.results, AppState.ranking, AppState.studies).fullText,
      methods: MethodsTextGenerator.generate(AppState.studies).text,
      prisma: PRISMAFlowDiagram.generate(AppState.studies, AppState.results).svg
    };
  });
  expect(r.best).toBe('P');
  expect(r.results).not.toContain('P showed the most favorable effect');
  expect(r.results).toContain('The reference P ranked first');
  expect(r.results).toContain('comprised 4 studies');
  expect(r.methods).toContain('comprised 4 studies');
  expect(r.methods).toContain('rated for 3 of 4 studies: 1 at low risk, 1 at some concerns, and 1 at high risk');
  expect(r.methods).not.toContain('Results were validated');
  expect(r.methods).toContain('P-scores (frequentist analog of SUCRA), calculated from the network estimates');
  expect(r.prisma).toContain('4 Studies Included');
  expect(r.prisma).not.toContain('Studies Identified');
});
