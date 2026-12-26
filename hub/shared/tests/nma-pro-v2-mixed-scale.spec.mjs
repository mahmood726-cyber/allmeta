// NMA Pro: an effect extracted in Rapid Review as HR or MD must not be pooled as an odds ratio.
import { test, expect } from '@playwright/test';

test('extracted hazard ratios are not pooled in an odds-ratio network', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof RapidReview !== 'undefined' && typeof Plotly !== 'undefined');
  const r = await page.evaluate(async () => {
    const text = m => `Mortality was lower with Drug A than placebo (hazard ratio ${m}, 95% CI 0.50 to 0.98; P=0.04).`;
    AppState.studies = [];
    AppState.rapidReviewRecords = RapidReview.mergeRecords([[1, 2].map(i => ({ id: 'pmid-' + i, pmid: '' + i, title: `Drug A versus Placebo: trial ${i}`, abstract: text('0.7' + i), source: 'PubMed', year: 2020, authors: ['Smith J'] }))]);
    for (const rec of AppState.rapidReviewRecords) { await RapidReview.extractRecord(rec.id, true); AppState.rapidReviewSelectedId = rec.id; RapidReview.addCheckedOutcomesToStudies(); }
    AppState.studies.push({ name: 'counts', treatment1: 'Drug A', events1: 10, n1: 100, treatment2: 'Placebo', events2: 20, n2: 100, year: 2020, rob: 'low' });
    const sel = document.getElementById('effectMeasureSelect');
    AppState.results = null;
    sel.value = 'OR'; await runAnalysis();
    const out = { rows: AppState.studies.length, or: AppState.results ? AppState.results.effects.effects : null, body: document.body.innerText };
    AppState.studies.pop(); sel.value = 'HR'; await runAnalysis();
    return { ...out, hr: Boolean(AppState.results) };
  });
  expect(r.rows).toBe(3);
  expect(r.or).toBeNull();
  expect(r.body).toContain('2 extracted rows are on another scale');
  expect(r.hr).toBe(true);
});

test('rows added after Run Analysis do not reach the Bayesian model or the meta-regression, and MD gets advice that can be followed', async ({ page }) => {
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html?empty=1');
  await page.waitForFunction(() => typeof RapidReview !== 'undefined' && typeof Plotly !== 'undefined');
  const r = await page.evaluate(async () => {
    const counts = i => ({ name: 'c' + i, treatment1: i % 2 ? 'A' : 'B', events1: 10 + i, n1: 100, treatment2: 'P', events2: 20, n2: 100, year: 2000 + i, rob: '' });
    const extracted = (type, i) => ({ name: 'x' + i, treatment1: 'A', treatment2: 'P', events1: '', n1: '', events2: '', n2: '', yi: -1, se: 0.2, vi: 0.04, year: 2010, rob: '', extractionEffectType: type });
    AppState.studies = [0, 1, 2, 3].map(counts);
    document.getElementById('effectMeasureSelect').value = 'OR';
    await runAnalysis();
    AppState.studies.push(extracted('HR', 1), extracted('HR', 2));
    AppState.bayesianResults = null; AppState.metaRegResults = null;
    await runBayesian();
    const cov = document.getElementById('covariate1Select'); cov.value = 'year';
    await runMetaRegression();
    const out = { cov: cov.value, bayes: AppState.bayesianResults, reg: AppState.metaRegResults };
    AppState.studies = [1, 2].map(i => extracted('MD', i));
    await runAnalysis();
    return { ...out, body: document.body.innerText };
  });
  expect(r.cov).toBe('year');
  expect(r.bayes).toBeNull();
  expect(r.reg).toBeNull();
  expect(r.body).toContain('the page has no setting for MD');
});
