import { test, expect } from '@playwright/test';
// The "Sensitivity analysis for publication bias" panel of pubbias-tests: what a user sees equals the R-validated module
// (unit/b3-pubbias-sens-r.test.mjs checks pubbias-tests/sensitivity.js against the R package PublicationBias 2.4.0),
// results clear when the input changes, and the main results table is untouched.
test.beforeEach(async ({ page }) => { await page.goto('/pubbias-tests/index.html'); });
const run = (page) => page.getByRole('button', { name: 'Run publication bias sensitivity', exact: true });
const cell = (page, row, key) => page.locator(`#alm-sens tr[data-sens-row="${row}"] td[data-sens-key="${key}"]`);
const value = async (page, row, key) => Number(await cell(page, row, key).getAttribute('data-sens-value'));
// Lodder-style clustered example typed by a user: 12 estimates from 5 studies.
const CLUSTERED = ['0.61, 0.20', '0.48, 0.18', '0.05, 0.22', '0.72, 0.25', '0.10, 0.15', '0.55, 0.21', '-0.08, 0.19', '0.44, 0.16', '0.39, 0.17', '0.02, 0.24', '0.66, 0.23', '0.15, 0.20'].join('\n');
const LABELS = 'a a b b b c c d d d e e';

test('keyboard user gets the corrected estimate, worst case, S-values, funnel and R code; the main table is unchanged', async ({ page }) => {
  await expect(page.locator('#sens-out')).toBeHidden();
  await expect(page.locator('#sens-csv')).toBeDisabled();
  const mainBefore = await page.locator('#body').innerHTML();
  await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#sens-status')).toHaveText('Sensitivity analysis calculated for k = 10 studies (8 affirmative, 2 non-affirmative).');
  const expected = await page.evaluate(() => {
    const rows = window.__almPubBiasEngine.analysisSet(false, document.getElementById('src').value).rows;
    const yi = rows.map((r) => r.te), vi = rows.map((r) => r.se * r.se);
    const m = AlmPubbiasSens.meta(yi, vi, null, 4, {}), s = AlmPubbiasSens.svalue(yi, vi, null, 0, {});
    return { est: m.corrected.estimate, lo: m.corrected.lo, worst: m.worst.estimate, un: m.uncorrected.estimate, ci: s.ci, sest: s.est };
  });
  expect(await value(page, 'corrected', 'estimate')).toBe(expected.est);
  expect(await value(page, 'uncorrected', 'estimate')).toBe(expected.un);
  expect(await value(page, 'worst', 'estimate')).toBe(expected.worst);
  await expect(cell(page, 'corrected', 'estimate')).toHaveText(expected.est.toFixed(4));
  // the corrected estimate lies between the worst case and the uncorrected estimate
  expect(expected.est).toBeLessThan(expected.un); expect(expected.est).toBeGreaterThan(expected.worst);
  expect(expected.sest.status).toBe('not_possible');
  await expect(cell(page, 'sval-est', 'sval-est')).toHaveText('Not possible');
  expect(expected.ci.status).toBe('value');
  expect(await value(page, 'sval-ci', 'sval-ci')).toBe(expected.ci.value);
  await expect(page.locator('#sens-sval-body')).toContainText('times more likely to be published than the others to move its confidence limit to 0.');
  await expect(page.locator('#sens-grid-body tr')).toHaveCount(10)   // nine standard ratios and the chosen 4;
  await expect(page.locator('#sens-funnel circle.sens-aff')).toHaveCount(8);
  await expect(page.locator('#sens-funnel circle.sens-non')).toHaveCount(2);
  await expect(page.locator('#sens-funnel path.sens-d-all')).toHaveCount(1);
  await expect(page.locator('#sens-rcall')).toContainText('pubbias_meta(yi = yi, vi = vi, selection_ratio = 4, selection_tails = 1, model_type = "robust", favor_positive = TRUE');
  await expect(page.locator('#sens-rcall')).toContainText('pubbias_svalue(yi = yi, vi = vi, q = 0,');
  expect(await page.locator('#body').innerHTML()).toBe(mainBefore);
  await expect(page.locator('#sens-csv')).toBeEnabled();
});

test('clusters, the fixed model and the options change the analysis as the module says', async ({ page }) => {
  await page.fill('#src', CLUSTERED);
  await page.fill('#sens-cluster', LABELS);
  await page.fill('#sens-eta', '10');
  await page.fill('#sens-q', '0.1');
  await run(page).click();
  await expect(page.locator('#sens-status')).toContainText('calculated for k = 12 studies');
  await expect(page.locator('#sens-method-note')).toContainText('sandwich standard errors over 5 clusters');
  const got = await page.evaluate(([src, labels]) => {
    const rows = window.__almPubBiasEngine.analysisSet(false, src).rows, yi = rows.map((r) => r.te), vi = rows.map((r) => r.se * r.se);
    const cl = labels.split(' ');
    const c = AlmPubbiasSens.meta(yi, vi, cl, 10, {}), i = AlmPubbiasSens.meta(yi, vi, null, 10, {}), s = AlmPubbiasSens.svalue(yi, vi, cl, 0.1, {});
    return { cse: c.corrected.se, ise: i.corrected.se, cdf: c.corrected.df, est: s.est };
  }, [CLUSTERED, LABELS]);
  expect(await value(page, 'corrected', 'se')).toBe(got.cse);
  expect(got.cse).not.toBe(got.ise);
  expect(await value(page, 'corrected', 'df')).toBe(got.cdf);
  expect(got.est.status).toBe('value');
  expect(await value(page, 'sval-est', 'sval-est')).toBe(got.est.value);
  await expect(page.locator('#sens-rcall')).toContainText('cluster <- c("a", "a", "b",');
  await expect(page.locator('#sens-rcall')).toContainText('cluster = cluster, selection_ratio = 10');
  // eta = 10 is already in the table of ratios; an unusual one is added to it
  await expect(page.locator('#sens-grid-body tr')).toHaveCount(9);
  await page.fill('#sens-eta', '7');
  await expect(page.locator('#sens-out')).toBeHidden();
  await run(page).click();
  await expect(page.locator('#sens-grid-body tr')).toHaveCount(10);
  // fixed model, 90% level, no small-sample inference
  await page.selectOption('#sens-model', 'fixed');
  await page.selectOption('#sens-small', 'false');
  await page.fill('#sens-level', '0.9');
  await run(page).click();
  await expect(page.locator('#sens-warnings')).toContainText('Clusters exist, but are ignored by the fixed-effects model');
  await expect(page.locator('#sens-ci-head')).toHaveText('90% CI');
  await expect(cell(page, 'corrected', 'df')).toHaveText('normal');
  await expect(page.locator('#sens-rcall')).toContainText('model_type = "fixed", favor_positive = TRUE, alpha_select = 0.05, ci_level = 0.9, small = FALSE');
  // favouring negative results against a positive pooled estimate is allowed, with R's warning
  await page.selectOption('#sens-favor', 'negative');
  await page.fill('#sens-q', '0');
  await run(page).click();
  await expect(page.locator('#sens-status')).toHaveText('Refused: There are zero affirmative studies. Model estimation cannot proceed.');
  await page.fill('#src', CLUSTERED + '\n-0.6, 0.2');
  await page.fill('#sens-cluster', LABELS + ' f');
  await run(page).click();
  await expect(page.locator('#sens-warnings')).toContainText('The favoured direction is opposite to the pooled estimate.');
});

test('changing the studies clears stale results and the CSV; the CSV carries full precision', async ({ page }) => {
  await run(page).click();
  const est = await value(page, 'corrected', 'estimate');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#sens-csv').click()]);
  expect(download.suggestedFilename()).toBe('pubbias-sensitivity.csv');
  const text = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  const lines = text.split('\n');
  expect(lines[0]).toBe('section,item,estimate,se,ci_lower,ci_upper,p_value,df');
  expect(lines[2].startsWith('estimate,"corrected (eta = 4)",' + String(est) + ',')).toBe(true);
  expect(text).toContain('\nsvalue,confidence limit to q,');
  expect(text).toContain('\nsetting,k_affirmative,"8",');
  expect(text).toContain('library(PublicationBias)');
  await page.fill('#src', (await page.inputValue('#src')) + '\n0.6, 0.3');
  await expect(page.locator('#sens-out')).toBeHidden();
  await expect(page.locator('#sens-csv')).toBeDisabled();
  await expect(page.locator('#sens-status')).toHaveText('Inputs changed: press Run publication bias sensitivity.');
});

test('bad options, a wrong number of cluster labels and one-sided data are refused with a reason and no numbers', async ({ page }) => {
  await page.fill('#sens-eta', '0.5');
  await run(page).click();
  await expect(page.locator('#sens-status')).toHaveText('Refused: The selection ratio η must be a number of at least 1.');
  await expect(page.locator('#sens-out')).toBeHidden();
  await page.fill('#sens-eta', '4');
  await page.fill('#sens-cluster', 'a b c');
  await run(page).click();
  await expect(page.locator('#sens-status')).toHaveText('Refused: there must be one cluster label per study (10 studies analysed, 3 labels given).');
  await page.fill('#sens-cluster', '');
  await page.fill('#src', '0.05, 0.2\n-0.02, 0.22\n0.1, 0.25\n0.03, 0.17');
  await run(page).click();
  await expect(page.locator('#sens-status')).toHaveText('Refused: There are zero affirmative studies. Model estimation cannot proceed.');
  await expect(page.locator('#sens-est-body tr')).toHaveCount(0);
  // q on the far side of the uncorrected estimate: estimates are shown, the S-values are refused with R's reason
  await page.fill('#src', CLUSTERED);
  await page.fill('#sens-q', '5');
  await run(page).click();
  await expect(page.locator('#sens-est-body tr')).toHaveCount(3);
  await expect(page.locator('#sens-sval-body')).toContainText('q must be less than this value (i.e., closer to zero).');
});
