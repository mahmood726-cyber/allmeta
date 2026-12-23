import { test, expect } from '@playwright/test';
// The "All limitmeta adjustments" panel: what a user sees equals the R-validated module
// (unit/b3-limit-adjust.test.mjs checks the module against metasens 1.5-3), and it never touches the main table.
test.beforeEach(async ({ page }) => { await page.goto('/limit-ma/index.html'); });

test('keyboard user gets three adjustments for the chosen tau^2, matching the module', async ({ page }) => {
  const run = page.getByRole('button', { name: 'Calculate all adjustments', exact: true });
  await expect(page.locator('#ladj-body tr')).toHaveCount(0);
  await expect(page.locator('#ladj-csv')).toBeDisabled();
  const mainBefore = await page.locator('#body').innerHTML();
  await run.focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#ladj-body tr')).toHaveCount(3);
  await expect(page.locator('#ladj-status')).toContainText('tau² (REML)');
  const shown = await page.locator('#ladj-body tr td:nth-child(2)').allTextContents();
  const expected = await page.evaluate(() => {
    const r = AlmLimitAdjust.fit(AlmLimitEngine.parse(document.getElementById('src').value), { method: 'REML' });
    return AlmLimitAdjust.ADJUST.map((a) => Number(r.adjust[a].est).toPrecision(6));
  });
  expect(shown).toEqual(expected);
  expect(await page.locator('#body').innerHTML()).toBe(mainBefore);
  await expect(page.locator('#ladj-csv')).toBeEnabled();
});

test('DL beta0 row equals the main table estimate; changing the estimator clears stale results', async ({ page }) => {
  await page.selectOption('#ladj-tau', 'DL');
  await page.getByRole('button', { name: 'Calculate all adjustments', exact: true }).click();
  const [panel, main] = await page.evaluate(() => [AlmLimitAdjust.last().adjust.beta0.est,
    AlmLimitEngine.fit(AlmLimitEngine.parse(document.getElementById('src').value)).limit_est]);
  expect(Math.abs(panel - main)).toBeLessThan(1e-12);
  await page.selectOption('#ladj-tau', 'PM');
  await expect(page.locator('#ladj-body tr')).toHaveCount(0);
  await expect(page.locator('#ladj-status')).toHaveText('Not calculated for the current input.');
  await expect(page.locator('#ladj-csv')).toBeDisabled();
});

test('CSV download carries every adjustment with full precision', async ({ page }) => {
  await page.getByRole('button', { name: 'Calculate all adjustments', exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#ladj-csv').click()]);
  expect(download.suggestedFilename()).toBe('limit-adjustments.csv');
  const text = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  const lines = text.trim().split(/\r?\n/);
  expect(lines[0]).toBe('method.tau,tau2,method.adjust,estimate,se,lower,upper,z,p');
  expect(lines.slice(1).map((l) => l.split(',')[2])).toEqual(['beta0', 'betalim', 'mulim']);
});

test('too few studies are refused with a reason and no numbers', async ({ page }) => {
  await page.fill('#src', '0.1,0.2\n0.3,0.25');
  await page.getByRole('button', { name: 'Calculate all adjustments', exact: true }).click();
  await expect(page.locator('#ladj-status')).toContainText('Not calculated:');
  await expect(page.locator('#ladj-body tr')).toHaveCount(0);
});
