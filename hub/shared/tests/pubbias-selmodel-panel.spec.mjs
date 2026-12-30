import { test, expect } from '@playwright/test';
// The "Selection models (metafor selmodel)" panel of pubbias-tests: what a user sees equals the R-validated module
// (unit/b3-selmodel-panel.test.mjs checks pubbias-tests/selmodel-panel.js against metafor 4.8-0), results clear
// when the input changes, and the main results table (with its own 3PSM row) is untouched.
test.beforeEach(async ({ page }) => { await page.goto('/pubbias-tests/index.html'); });
const run = (page) => page.getByRole('button', { name: 'Fit selection model', exact: true });

test('keyboard user fits the default step function and sees mu, tau^2, delta, the LRT and the R call', async ({ page }) => {
  await expect(page.locator('#selp-body tr')).toHaveCount(0);
  await expect(page.locator('#selp-csv')).toBeDisabled();
  const mainBefore = await page.locator('#body').innerHTML();
  await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#selp-body tr')).toHaveCount(2);
  await expect(page.locator('#selp-delta-body tr')).toHaveCount(2);
  await expect(page.locator('#selp-status')).toContainText('Test for selection');
  await expect(page.locator('#selp-rcall')).toContainText('selmodel(res, type = "stepfun", steps = c(0.025))');
  const shown = await page.locator('#selp-body tr').first().locator('td').first().textContent();
  const expected = await page.evaluate(() => {
    const rows = window.__almPubBiasEngine.analysisSet(false, document.getElementById('src').value).rows;
    return Number(AlmSelPanel.fit(rows.map((r) => r.te), rows.map((r) => r.se * r.se), { type: 'stepfun', steps: [0.025] }).mu).toPrecision(6);
  });
  expect(shown).toBe(expected);
  expect(await page.locator('#body').innerHTML()).toBe(mainBefore);
  await expect(page.locator('#selp-csv')).toBeEnabled();
});

test('own cut-points and another type; changing the input or the type clears stale results', async ({ page }) => {
  await page.fill('#selp-steps', '0.025, 0.05, 0.5');
  await run(page).click();
  await expect(page.locator('#selp-delta-body tr')).toHaveCount(4);
  await expect(page.locator('#selp-status')).toContainText('χ²(3)');
  await page.fill('#src', (await page.inputValue('#src')) + '\n0.6, 0.3');
  await expect(page.locator('#selp-body tr')).toHaveCount(0);
  await expect(page.locator('#selp-status')).toHaveText('Not calculated for the current input.');
  await page.selectOption('#selp-type', 'halfnorm');
  await expect(page.locator('#selp-steps-wrap')).toBeHidden();
  await run(page).click();
  await expect(page.locator('#selp-delta-body tr')).toHaveCount(1);
  await expect(page.locator('#selp-rcall')).toContainText('type = "halfnorm")');
  await page.selectOption('#selp-type', 'power');
  await expect(page.locator('#selp-body tr')).toHaveCount(0);
  await expect(page.locator('#selp-csv')).toBeDisabled();
});

test('CSV download carries mu, tau^2, every delta, the LRT and logLik at full precision', async ({ page }) => {
  await run(page).click();
  await expect(page.locator('#selp-csv')).toBeEnabled();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#selp-csv').click()]);
  expect(download.suggestedFilename()).toBe('selection-model.csv');
  const text = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  const lines = text.trim().split(/\r?\n/);
  expect(lines[0]).toBe('type,steps,parameter,estimate,se,lower,upper,z,p');
  expect(lines.slice(1).map((l) => l.split(',')[2])).toEqual(['mu', 'tau2', 'delta1', 'delta2', 'LRT', 'logLik']);
});

test('too few studies and bad cut-points are refused with a reason and no numbers', async ({ page }) => {
  await page.fill('#src', '0.1, 0.2\n0.3, 0.25');
  await run(page).click();
  await expect(page.locator('#selp-status')).toContainText('Not calculated: Number of studies (k=2) is too small');
  await expect(page.locator('#selp-body tr')).toHaveCount(0);
  await page.fill('#src', '0.1, 0.2\n0.3, 0.25\n0.2, 0.1\n0.5, 0.2');
  await page.fill('#selp-steps', '0.025, abc');
  await run(page).click();
  await expect(page.locator('#selp-status')).toContainText('Not calculated: Cut-point "abc" is not a number.');
  await expect(page.locator('#selp-body tr')).toHaveCount(0);
});

// Codex review of #860: loading a CSV set the studies without an input event, so the panel kept the previous fit and its
// download stayed active for studies it was not fitted to. The upload goes through the page's real file input.
test('loading a CSV clears a previous fit and disables its download', async ({ page }) => {
  await run(page).click();
  await expect(page.locator('#selp-csv')).toBeEnabled();
  await expect(page.locator('#selp-body tr')).toHaveCount(2);
  await page.locator('#alm-csv-mount input[type="file"]').setInputFiles({ name: 'studies.csv', mimeType: 'text/csv',
    buffer: Buffer.from('yi,sei\n0.5,0.1\n0.2,0.15\n0.9,0.3\n0.1,0.05\n0.4,0.2\n') });
  await expect(page.locator('#src')).toHaveValue(/^0\.5, 0\.1\n/);
  await expect(page.locator('#selp-body tr')).toHaveCount(0);
  await expect(page.locator('#selp-delta-body tr')).toHaveCount(0);
  await expect(page.locator('#selp-csv')).toBeDisabled();
  await expect(page.locator('#selp-status')).toHaveText('Not calculated for the current input.');
});

test('the extras worked example replaces the studies and clears a previous fit', async ({ page }) => {
  await run(page).click();
  await expect(page.locator('#selp-csv')).toBeEnabled();
  await page.locator('#plus-example').click();
  await expect(page.locator('#format')).toHaveValue('binary');
  await expect(page.locator('#selp-body tr')).toHaveCount(0);
  await expect(page.locator('#selp-csv')).toBeDisabled();
});

test('the weight curve is drawn for every type and removed when the input or the type changes', async ({ page }) => {
  for (const type of ['stepfun', 'beta', 'halfnorm', 'negexp', 'logistic', 'power']) {
    await page.selectOption('#selp-type', type);
    await expect(page.locator('#selp-wplot')).toBeHidden();
    await run(page).click();
    await expect(page.locator('#selp-wplot svg path')).toHaveCount(1);
    expect(await page.locator('#selp-wplot svg').evaluate((e) => /NaN|Infinity/.test(e.outerHTML))).toBe(false);
  }
  await page.fill('#src', (await page.inputValue('#src')) + '\n0.6, 0.3');
  await expect(page.locator('#selp-wplot')).toBeHidden();
  await expect(page.locator('#selp-wplot svg')).toHaveCount(0);
});
