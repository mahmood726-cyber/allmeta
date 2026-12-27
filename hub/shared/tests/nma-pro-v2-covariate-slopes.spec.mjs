// NMA Pro, Advanced tab: covariate slopes per treatment (bubble matrix).
import { test, expect } from '@playwright/test';

// The thrombolytics example against tPA; R 4.5.1, metafor 4.8-0 rma.uni: comparator as factor plus covariate, the page's tau2; [slope, SE, p]
const R = { year: [0.07635514, 0.11204149, 0.49556157], meanAge: [-0.07714899, 0.13801680, 0.57617360], propMale: [-2.54674900, 7.27666440, 0.72634731] };

test('covariate slopes stay within a comparator and are judged by their SE', async ({ page }) => {
  page.on('dialog', d => d.accept(d.defaultValue()));
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined');
  await page.evaluate(async () => { loadDemo(); AppState.reference = 'tPA'; updateReferenceSelect(); await runAnalysis(); });
  const r = await page.evaluate(() => MetaRegBubbleMatrix.analyze(AppState.studies, AppState.results));
  // SK is the only treatment with two studies or more to spare against its comparators
  expect(r.bubbles.map(b => b.covariate + ' ' + b.treatment)).toEqual(['year SK', 'meanAge SK', 'propMale SK']);
  for (const b of r.bubbles) [b.slope, b.se, b.p].forEach((v, i) => expect(v).toBeCloseTo(R[b.covariate][i], 4));
  expect(r.nSignificant).toBe(0);
  await page.evaluate(() => runAdvancedMethod('metaregmatrix'));
  await expect(page.locator('#advancedResultsContainer')).toContainText('0 of 3 covariate slopes have p < 0.05');
});

// Studies M5 and M6 have three arms: their rows share an arm and are correlated.
// R: generalised least squares with the arm covariance and tau2/2 between rows of one study, the page's REML tau2; [slope, SE, p]
test('covariate slopes: the rows of a three-arm study are not counted as independent', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof BenchmarkDatasets !== 'undefined' && typeof Plotly !== 'undefined' && document.getElementById('studyTableBody'));
  const rows = [
    ["M1", "P", "Q", 0.29, 0.324908, 2000],
    ["M2", "P", "R", 1.11, 0.636563, 2002],
    ["M3", "P", "S", 0.7, 0.351574, 2004],
    ["M4", "Q", "R", 1.47, 0.43813, 2006],
    ["M5", "P", "Q", 2.04, 0.439489, 2008],
    ["M5", "P", "R", 1.59, 0.383344, 2008],
    ["M5", "Q", "R", -0.45, 0.419793, 2008],
    ["M6", "P", "R", 1.65, 0.46325, 2010],
    ["M6", "P", "S", -0.1, 0.358142, 2010],
    ["M6", "R", "S", -1.75, 0.494988, 2010],
    ["M7", "Q", "S", -1.5, 0.404035, 2012],
    ["M8", "P", "Q", 2.19, 0.426945, 2014]
  ];
  const r = await page.evaluate(async rows => {
    AppState.studies = rows.map(([name, treatment1, treatment2, yi, vi, year]) => ({ name, treatment1, treatment2, yi, vi, year }));
    document.getElementById('effectMeasureSelect').value = 'SMD';
    AppState.reference = 'P'; renderStudyTable();
    await runAnalysis();
    return { tau2: AppState.results.tau2, bubbles: MetaRegBubbleMatrix.analyze(AppState.studies, AppState.results).bubbles };
  }, rows);
  expect(r.tau2).toBeCloseTo(0.270681, 5);
  const expected = { Q: [-0.15244199, 0.08018429, 0.05728297], R: [-0.01367427, 0.15226052, 0.92843949] };
  expect(r.bubbles.map(b => b.treatment)).toEqual(['Q', 'R']);
  for (const b of r.bubbles) [b.slope, b.se, b.p].forEach((v, i) => expect(v).toBeCloseTo(expected[b.treatment][i], 4));
  // taken as independent rows, Q had p = 0.049 and was flagged
  expect(r.bubbles.some(b => b.significant)).toBe(false);
  expect(r.bubbles[0].nStudies).toBe(5);
});
