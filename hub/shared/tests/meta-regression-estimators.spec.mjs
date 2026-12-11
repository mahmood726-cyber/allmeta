import { test, expect } from '@playwright/test';
// The "tau^2 estimator and test" panel on meta-regression: what a user sees equals the R-validated module
// (unit/b2-metareg-estimators.test.mjs checks the module against metafor 4.8-0), and the page's own results never change.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto('/meta-regression/index.html');
});
const fitButton = (page) => page.getByRole('button', { name: 'Fit model', exact: true });

test('default REML + z fit with keyboard; the main results are untouched', async ({ page }) => {
  await expect(page.locator('#mrest-status')).toHaveText('Not fitted for the current input.');
  await expect(page.locator('#mrest-csv')).toBeDisabled();
  await expect(page.locator('#mrest-method')).toHaveValue('REML');
  await expect(page.locator('#mrest-test')).toHaveValue('z');
  const mainBefore = await page.locator('#stats-wrap').innerHTML();
  await fitButton(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#mrest-coef tbody tr')).toHaveCount(2);
  const shown = await page.locator('#mrest-coef tbody td:nth-child(2)').allTextContents();
  const expected = await page.evaluate(() => {
    const s = window._almLastStudies();
    const r = AlmMetaRegEstimators.fit({ yi: s.map((x) => x.est), vi: s.map((x) => x.v), mods: s.map((x) => [x.x]), names: ['x'], method: 'REML', test: 'z' });
    return r.coef.map((c) => c.estimate.toFixed(4));
  });
  expect(shown).toEqual(expected);
  expect(await page.locator('#stats-wrap').innerHTML()).toBe(mainBefore);
  await expect(page.locator('#mrest-r')).toContainText('method = "REML", test = "z"');
  await expect(page.locator('#mrest-csv')).toBeEnabled();
});

test('PM + adhoc reproduces the page\'s own numbers; changing the estimator clears the result', async ({ page }) => {
  await page.selectOption('#mrest-method', 'PM');
  await page.selectOption('#mrest-test', 'adhoc');
  await fitButton(page).click();
  const [panel, main] = await page.evaluate(() => [AlmMetaRegEstimators.last().result, window.__almResults()]);
  for (const [a, b] of [[panel.tau2, main.tau2_pm], [panel.coef[1].estimate, main.slope], [panel.coef[1].se, main.slope_se],
    [panel.coef[1].ci_lb, main.slope_ci_lb], [panel.coef[1].p, main.slope_p], [panel.QE, main.QE], [panel.R2 / 100, main.R2_tau2]]) {
    expect(Math.abs(a - b)).toBeLessThan(1e-10 * Math.max(1, Math.abs(b)));
  }
  await page.selectOption('#mrest-method', 'DL');
  await expect(page.locator('#mrest-coef')).toHaveCount(0);
  await expect(page.locator('#mrest-status')).toHaveText('Not fitted for the current input.');
  await expect(page.locator('#mrest-csv')).toBeDisabled();
});

test('two moderators with predictions; editing the main data clears the result; CSV download', async ({ page }) => {
  await page.fill('#mrest-extra', 'year\n2001\n2003\n2004\n2008\n2012\n2010\n2000\n2005');
  await page.fill('#mrest-newmods', '40, 2005');
  await page.selectOption('#mrest-test', 'knha');
  await fitButton(page).click();
  await expect(page.locator('#mrest-coef tbody tr')).toHaveCount(3);
  await expect(page.locator('#mrest-pred tbody tr')).toHaveCount(1);
  await expect(page.locator('[data-mrest="QM"]')).toContainText('F(df1 = 2, df2 = 5)');
  await expect(page.locator('#mrest-r')).toContainText('mods = ~ x + year');
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#mrest-csv').click()]);
  expect(download.suggestedFilename()).toBe('meta-regression-rma.csv');
  const text = await download.createReadStream().then((s) => s.toArray()).then((b) => Buffer.concat(b).toString('utf8'));
  const lines = text.trim().split(/\r?\n/);
  expect(lines[0]).toBe('section,term,estimate,se,statistic,df1,df2,p,ci_lb,ci_ub,pi_lb,pi_ub');
  expect(lines.slice(1, 4).map((l) => l.split(',')[1])).toEqual(['intrcpt', 'x', 'year']);
  await page.locator('#f-data').press('End');
  await page.locator('#f-data').type(' ');
  await expect(page.locator('#mrest-coef')).toHaveCount(0);
  await expect(page.locator('#mrest-csv')).toBeDisabled();
});

test('extra rows that do not match the studies are refused with a reason and no numbers', async ({ page }) => {
  await page.fill('#mrest-extra', 'year\n2001\n2003');
  await fitButton(page).click();
  await expect(page.locator('#mrest-status')).toContainText('Not fitted: Extra moderators: 2 data rows, but the page analysed 8 studies');
  await expect(page.locator('#mrest-coef')).toHaveCount(0);
});

// Codex review (#861): loading a CSV (here with Windows CRLF line ends) replaces the studies, so a fitted panel
// must clear; the 8 studies are dat.mcdaniel1994::002 rows 2,16,45,53,81,89,146,158 with x = 1..8, which metafor
// fits (rma(..., method = "REML", control = list(threshold = 1e-12, maxiter = 10000)): tau2 = 0.0019837642) and
// the panel used to refuse ("Fisher scoring did not converge").
test('a CSV upload with CRLF line ends clears the fit; the new 8 studies are fitted as metafor fits them', async ({ page }) => {
  await fitButton(page).click();
  await expect(page.locator('#mrest-coef tbody tr')).toHaveCount(2);
  const csv = ['study,yi,vi,x', 'S1,0.36,0.011141120000000003,1', 'S2,0.08,0.05484672000000001,2', 'S3,0.3,0.013356451612903225,3',
    'S4,0.16,0.002851217297297297,4', 'S5,0.41,0.02386405551724138,5', 'S6,0.22,0.01257698,6', 'S7,0.23,0.029899947000000003,7',
    'S8,0.23,0.0089699841,8'].join('\r\n') + '\r\n';
  await page.locator('#alm-csv-mount input[type="file"]').setInputFiles({ name: 'mcdaniel.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(page.locator('#f-data')).toHaveValue(/^S1, 0\.36, /);
  await expect(page.locator('#mrest-coef')).toHaveCount(0);
  await expect(page.locator('#mrest-status')).toHaveText('Not fitted for the current input.');
  await fitButton(page).click();
  await expect(page.locator('#mrest-status')).toHaveText('Fitted: k = 8, τ² (REML) = 0.0020, test = z.');
  const tau2 = await page.evaluate(() => AlmMetaRegEstimators.last().result.tau2);
  expect(Math.abs(tau2 - 0.0019837642074396473)).toBeLessThan(1e-10);
});
