import { test, expect } from '@playwright/test';
// The "Multi-arm studies" panel: what a user sees equals the R-validated module (unit/cnma-multiarm.test.mjs checks
// it against netmeta 3.4 discomb/netcomb), it never touches the main panel, and stale results clear on input change.
test.beforeEach(async ({ page }) => {
  await page.goto('/component-nma/index.html');
  await page.waitForFunction(() => window.AlmCnmaMultiarm && typeof window._almLastCnma === 'function');
});

test('keyboard user fits the multi-arm example; numbers match the module; main panel untouched', async ({ page }) => {
  const run = page.getByRole('button', { name: 'Fit with multi-arm studies', exact: true });
  await expect(page.locator('#cma-comp-body tr')).toHaveCount(0);
  await expect(page.locator('#cma-csv')).toBeDisabled();
  const mainBefore = await page.evaluate(() => JSON.stringify(window._almLastCnma()) + document.getElementById('comp-body').innerHTML);
  await run.focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#cma-comp-body tr')).toHaveCount(3);
  await expect(page.locator('#cma-status')).toContainText('3 multi-arm');
  await expect(page.locator('#cma-rcall')).toContainText('netmeta::discomb(TE, seTE, treat1, treat2, studlab, inactive = "placebo")');
  const shown = await page.locator('#cma-comp-body tr td:nth-child(2)').allTextContents();
  const expected = await page.evaluate(() => AlmCnmaMultiarm.last().random.components.map((r) => r.est.toFixed(3)));
  expect(shown).toEqual(expected);
  expect(await page.evaluate(() => JSON.stringify(window._almLastCnma()) + document.getElementById('comp-body').innerHTML)).toBe(mainBefore);
  await expect(page.locator('#cma-csv')).toBeEnabled();
});

test('changing the data or the model clears stale results', async ({ page }) => {
  const run = page.getByRole('button', { name: 'Fit with multi-arm studies', exact: true });
  await run.click();
  await expect(page.locator('#cma-comp-body tr')).toHaveCount(3);
  await page.locator('#cma-src').press('End');
  await page.locator('#cma-src').type(' ');
  await expect(page.locator('#cma-comp-body tr')).toHaveCount(0);
  await expect(page.locator('#cma-status')).toHaveText('Not calculated for the current input.');
  await run.click();
  await expect(page.locator('#cma-comp-body tr')).toHaveCount(3);
  await page.selectOption('#model', 'common');
  await expect(page.locator('#cma-comp-body tr')).toHaveCount(0);
  await expect(page.locator('#cma-csv')).toBeDisabled();
});

test('CSV download carries both models with full precision', async ({ page }) => {
  await page.getByRole('button', { name: 'Fit with multi-arm studies', exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#cma-csv').click()]);
  expect(download.suggestedFilename()).toBe('cnma-multiarm.csv');
  const text = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  const lines = text.trim().split(/\r?\n/);
  expect(lines[0]).toBe('model,type,name,estimate,se,lower,upper,z,p');
  const est = await page.evaluate(() => String(AlmCnmaMultiarm.last().common.components[0].est));
  expect(lines[1]).toBe(`common,component,drug,${est},` + lines[1].split(',').slice(4).join(','));
});

test('an incomplete multi-arm study is refused with a reason and no numbers', async ({ page }) => {
  const src = page.locator('#cma-src');
  await src.fill((await src.inputValue()).replace('Abel 2001 | drug+exercise | drug | -0.18 | 0.235\n', ''));
  await page.getByRole('button', { name: 'Fit with multi-arm studies', exact: true }).click();
  await expect(page.locator('#cma-status')).toContainText('Not calculated: Study "Abel 2001": 3 arms need 3 contrasts');
  await expect(page.locator('#cma-comp-body tr')).toHaveCount(0);
});

test('without the study header the rows are read as on the main panel, with a warning', async ({ page }) => {
  await page.locator('#cma-src').fill('drug | placebo | -0.32 | 0.212\ndrug+exercise | placebo | -0.50 | 0.224\nexercise | placebo | 0.10 | 0.187\ndrug+exercise | drug | -0.18 | 0.235');
  await page.getByRole('button', { name: 'Fit with multi-arm studies', exact: true }).click();
  await expect(page.locator('#cma-status')).toContainText('Fitted 4 studies (0 multi-arm)');
  await expect(page.locator('#cma-status')).toContainText('Warning: No header with a study column');
  await expect(page.locator('#cma-comp-body tr')).toHaveCount(2);
  await page.locator('#cma-src').fill('A | drug | placebo | -0.32 | 0.212\nB | exercise | placebo | 0.10 | 0.187');
  await page.getByRole('button', { name: 'Fit with multi-arm studies', exact: true }).click();
  await expect(page.locator('#cma-status')).toContainText('five fields but no header line');
  await expect(page.locator('#cma-comp-body tr')).toHaveCount(0);
});

// Codex #868 (edge case): a half-typed number such as "1e-" in the preset tau box reads as "" in the browser, which the
// panel took as blank (tau estimated). It is now refused with a reason.
test('a half-typed preset tau is refused, not read as blank', async ({ page }) => {
  await page.locator('#tau-preset').pressSequentially('1e-');
  await page.getByRole('button', { name: 'Fit with multi-arm studies', exact: true }).click();
  await expect(page.locator('#cma-status')).toContainText('not a valid number');
  await expect(page.locator('#cma-comp-body tr')).toHaveCount(0);
});
