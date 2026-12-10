import { test, expect } from '@playwright/test';
// The "Influence under any tau^2 estimator" panel: what a user sees equals the R-validated module
// (unit/b1-influence-estimators.test.mjs checks the module against metafor 4.8-0), and it never touches the main table.
test.beforeEach(async ({ page }) => {
  await page.goto('/influence/index.html');
  await expect(page.locator('#body tr').first()).toBeVisible();
});

// The page's autosave module stamps data-autosave-index on the main table's inputs whenever it rescans;
// that bookkeeping attribute is not a change to the table, so it is left out of the comparison.
const mainHtml = async (page) => (await page.locator('#body').innerHTML()).replace(/ data-autosave-index="\d+"/g, '');

test('keyboard user gets influence() for the chosen estimator, matching the module; main table unchanged', async ({ page }) => {
  const mainBefore = await mainHtml(page);
  await expect(page.locator('#infest-body tr')).toHaveCount(0);
  await expect(page.locator('#infest-csv')).toBeDisabled();
  await page.selectOption('#infest-method', 'DL');
  await page.locator('#infest-run').focus(); await page.keyboard.press('Enter');
  const k = await page.locator('#body tr').count() - 1;
  await expect(page.locator('#infest-body tr')).toHaveCount(k);
  const shown = await page.locator('#infest-body tr td:nth-child(2)').allTextContents();
  const expected = await page.evaluate(() => AlmInfluenceEstimators.fit(__almInfluenceParse(document.getElementById('src').value).rows, { method: 'DL' })
    .studies.map((s) => s.rstudent.toFixed(4)));
  expect(shown).toEqual(expected);
  await expect(page.locator('#infest-r')).toContainText('method = "DL"');
  await expect(page.locator('#infest-full')).toContainText('DerSimonian');
  expect(await mainHtml(page)).toBe(mainBefore);
  await expect(page.locator('#infest-csv')).toBeEnabled();
});

test('REML equals the main table; changing the input or the estimator clears the panel', async ({ page }) => {
  await page.getByRole('button', { name: 'Calculate influence for this estimator' }).click();
  const [panel, main] = await page.evaluate(() => [AlmInfluenceEstimators.last().studies.map((s) => [s.rstudent, s.cook_d, s.l1o.estimate]),
    _almLastDiag().map((d) => [d.resid, d.cooksD, d.loo_mu])]);
  expect(panel).toEqual(main);
  await page.selectOption('#infest-method', 'PM');
  await expect(page.locator('#infest-body tr')).toHaveCount(0);
  await expect(page.locator('#infest-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#infest-csv')).toBeDisabled();
  await page.getByRole('button', { name: 'Calculate influence for this estimator' }).click();
  await expect(page.locator('#infest-csv')).toBeEnabled();
  await page.locator('#src').press('End'); await page.locator('#src').type('\n0.4, 0.2, New');
  await expect(page.locator('#infest-body tr')).toHaveCount(0);
  await expect(page.locator('#infest-csv')).toBeDisabled();
});

test('CSV download carries every influence() and leave1out() column at full precision', async ({ page }) => {
  await page.selectOption('#infest-method', 'SJ');
  await page.getByRole('button', { name: 'Calculate influence for this estimator' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#infest-csv').click()]);
  expect(download.suggestedFilename()).toBe('influence-SJ.csv');
  const text = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  const lines = text.trim().split(/\r?\n/);
  expect(lines[0]).toBe('method,study,yi,vi,rstudent,dffits,cook.d,cov.r,tau2.del,QE.del,hat,weight,dfbetas,inf,leave1out.estimate,leave1out.se,leave1out.zval,leave1out.pval,leave1out.ci_lb,leave1out.ci_ub,leave1out.Q,leave1out.Qp,leave1out.tau2,leave1out.I2,leave1out.H2');
  const r = await page.evaluate(() => AlmInfluenceEstimators.last());
  expect(lines.length).toBe(r.k + 2);
  expect(Number(lines[1].split(',')[4])).toBe(r.studies[0].rstudent);
});

test('too few studies are refused with a reason and no numbers', async ({ page }) => {
  await page.fill('#src', '0.1, 0.2\n0.3, 0.25');
  await page.getByRole('button', { name: 'Calculate influence for this estimator' }).click();
  await expect(page.locator('#infest-status')).toContainText('Not calculated: At least 3 studies');
  await expect(page.locator('#infest-body tr')).toHaveCount(0);
});

test('loading a CSV file clears the panel (results and CSV download), like a typed edit', async ({ page }) => {
  // Codex #858: the CSV loader set #src.value without an input event, so the panel kept the old results.
  await page.selectOption('#infest-method', 'DL');
  await page.getByRole('button', { name: 'Calculate influence for this estimator' }).click();
  await expect(page.locator('#infest-csv')).toBeEnabled();
  await page.locator('#alm-csv-mount input[type="file"]').setInputFiles({ name: 'new.csv', mimeType: 'text/csv',
    buffer: Buffer.from('study,yi,vi\nA,0.1,0.04\nB,0.5,0.09\nC,-0.2,0.0625\nD,0.3,0.01\n') });
  await expect(page.locator('#src')).toHaveValue(/^0\.1, 0\.2, A/);
  await expect(page.locator('#infest-body tr')).toHaveCount(0);
  await expect(page.locator('#infest-full')).toHaveText('');
  await expect(page.locator('#infest-r')).toHaveText('');
  await expect(page.locator('#infest-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#infest-csv')).toBeDisabled();
  expect(await page.evaluate(() => AlmInfluenceEstimators.last())).toBeNull();
});

// Codex #858 re-review: Undo and Clear all restore #src programmatically (no event), so the panel kept the old
// results and an enabled CSV download for data it was not calculated from.
const expectCleared = async (page) => {
  await expect(page.locator('#infest-body tr')).toHaveCount(0);
  await expect(page.locator('#infest-full')).toHaveText('');
  await expect(page.locator('#infest-r')).toHaveText('');
  await expect(page.locator('#infest-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#infest-csv')).toBeDisabled();
  expect(await page.evaluate(() => AlmInfluenceEstimators.last())).toBeNull();
};

test('Undo clears the panel (results and CSV download)', async ({ page }) => {
  const original = await page.locator('#src').inputValue();
  await page.locator('#alm-csv-mount input[type="file"]').setInputFiles({ name: 'new.csv', mimeType: 'text/csv',
    buffer: Buffer.from('study,yi,vi\nA,0.1,0.04\nB,0.5,0.09\nC,-0.2,0.0625\nD,0.3,0.01\n') }); // snapshots for Undo
  await expect(page.locator('#src')).toHaveValue(/^0\.1, 0\.2, A/);
  await page.getByRole('button', { name: 'Calculate influence for this estimator' }).click();
  await expect(page.locator('#infest-body tr')).toHaveCount(4);
  await expect(page.locator('#infest-csv')).toBeEnabled();
  await page.locator('#alm-undo-mount button[data-action="undo"]').click();
  await expect(page.locator('#src')).toHaveValue(original);
  await expectCleared(page);
});

test('Clear all clears the panel (results and CSV download)', async ({ page }) => {
  await page.getByRole('button', { name: 'Calculate influence for this estimator' }).click();
  await expect(page.locator('#infest-csv')).toBeEnabled();
  await page.locator('#alm-undo-mount button[data-action="clear"]').click();
  await page.locator('#alm-undo-mount dialog button[value="confirm"]').click();
  await expect(page.locator('#src')).toHaveValue('');
  await expectCleared(page);
});

test('Reset clears the panel (results and CSV download)', async ({ page }) => {
  await page.getByRole('button', { name: 'Calculate influence for this estimator' }).click();
  await expect(page.locator('#infest-csv')).toBeEnabled();
  page.once('dialog', (d) => d.accept());
  await page.evaluate(() => document.getElementById('btn-reset').click()); // hidden legacy button, kept for compat
  await expect(page.locator('#src')).toHaveValue('');
  await expectCleared(page);
});
