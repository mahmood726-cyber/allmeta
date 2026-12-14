import { test, expect } from '@playwright/test';
// GOSH "All subsets with another tau^2 estimator" panel: what a user sees equals the R-validated module
// (unit/b1-gosh-estimators.test.mjs checks gosh/estimators.js against metafor 4.8 gosh), and the FE/DL page is untouched.
test.beforeEach(async ({ page }) => { await page.goto('/gosh/index.html'); await expect(page.locator('#m-n')).not.toHaveText('0'); });

test('keyboard user gets REML for every subset; scatter, summary and R call; main page unchanged', async ({ page }) => {
  const main = async () => page.evaluate(() => [document.getElementById('m-n').textContent, document.getElementById('m-est').textContent,
    document.getElementById('m-i2').textContent, document.getElementById('plot').innerHTML, JSON.stringify(window._almLastGosh())]);
  const before = await main();
  await expect(page.locator('#gest-method')).toHaveValue('REML');
  await expect(page.locator('#gest-dl-res')).toBeDisabled();
  await page.locator('#gest-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#gest-status')).toContainText('All 511 non-empty subsets of 9 studies refitted with Restricted maximum likelihood');
  await expect(page.locator('#gest-fits')).toContainText('Model fits attempted: 511. Model fits succeeded: 511.');
  await expect(page.locator('#gest-plot path')).toHaveAttribute('data-points', '511');
  const shown = await page.locator('#gest-table tr[data-row="estimate"] td').allTextContents();
  const expected = await page.evaluate(() => {
    const rows = window.__almGoshParse(document.getElementById('src').value);
    const r = AlmGoshEstimators.enumerate(rows.map((x) => x.te), rows.map((x) => x.se), 'REML');
    const s = AlmGoshEstimators.summary(r).find((x) => x.key === 'estimate').stats;
    return AlmGoshEstimators.STATS.map((q) => AlmGoshSummary.formatFixed(s[q], 4));
  });
  expect(shown).toEqual(expected);
  await expect(page.locator('#gest-r')).toContainText('method = "REML"');
  expect(await main()).toEqual(before);
  await expect(page.locator('#gest-dl-res')).toBeEnabled();
});

test('CSV has metafor res columns; changing the estimator or the data clears the result', async ({ page }) => {
  await page.selectOption('#gest-method', 'PM');
  await page.getByRole('button', { name: 'Fit all subsets with this estimator' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#gest-dl-res').click()]);
  expect(download.suggestedFilename()).toBe('gosh-PM-res.csv');
  const text = Buffer.concat(await (await download.createReadStream()).toArray()).toString('utf8');
  const lines = text.trim().split(/\r?\n/);
  expect(lines[0]).toBe('row,k,QE,I2,H2,tau2,tau,estimate,metafor_rma_fails');
  expect(lines.length).toBe(512);
  await page.selectOption('#gest-method', 'ML');
  await expect(page.locator('#gest-table')).toBeHidden();
  await expect(page.locator('#gest-dl-res')).toBeDisabled();
  await page.getByRole('button', { name: 'Fit all subsets with this estimator' }).click();
  await expect(page.locator('#gest-table')).toBeVisible();
  await page.fill('#src', '0.1, 0.2\n0.3, 0.25\n0.2, 0.1\n0.5, 0.3');
  await expect(page.locator('#gest-status')).toHaveText('Inputs changed. Fit again to use the current inputs.');
  await expect(page.locator('#gest-dl-res')).toBeDisabled();
});

test('more than 15 studies are refused with a reason and no numbers', async ({ page }) => {
  await page.fill('#src', Array.from({ length: 16 }, (_, i) => `${(i % 5) / 10}, 0.${i + 10}`).join('\n'));
  await page.getByRole('button', { name: 'Fit all subsets with this estimator' }).click();
  await expect(page.locator('#gest-status')).toContainText('Not calculated: This panel enumerates every subset and is limited to 15 studies');
  await expect(page.locator('#gest-table')).toBeHidden();
});

test('loading a CSV (sets the input without an input event) clears the result', async ({ page }) => {
  await page.getByRole('button', { name: 'Fit all subsets with this estimator' }).click();
  await expect(page.locator('#gest-table')).toBeVisible();
  await page.locator('#alm-csv-mount input[type="file"]').setInputFiles({ name: 'four.csv', mimeType: 'text/csv',
    buffer: Buffer.from('yi,sei,study\n0.1,0.2,A\n0.3,0.25,B\n0.2,0.1,C\n0.5,0.3,D\n') });
  await expect(page.locator('#m-n')).toHaveText('15'); // 2^4 - 1 subsets on the main page
  await expect(page.locator('#gest-status')).toHaveText('Inputs changed. Fit again to use the current inputs.');
  await expect(page.locator('#gest-table')).toBeHidden();
  await expect(page.locator('#gest-dl-res')).toBeDisabled();
  await page.getByRole('button', { name: 'Fit all subsets with this estimator' }).click();
  await expect(page.locator('#gest-status')).toContainText('All 15 non-empty subsets of 4 studies');
});

test('the panel controls are not autosaved (the page draft stays what it was)', async ({ page }) => {
  await page.evaluate(() => localStorage.clear());
  await page.selectOption('#gest-method', 'ML');
  await page.locator('#src').dispatchEvent('input');
  await page.waitForFunction(() => localStorage.getItem('alm-autosave:gosh'));
  const keys = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('alm-autosave:gosh')).values));
  expect(keys).toContain('src');
  expect(keys.filter((k) => k.startsWith('gest-'))).toEqual([]);
});
