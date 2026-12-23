import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
// pc2 round 12 on the p-value panels of the p-curve page: decimal commas refused in the combine panel, the R code of the
// plots panel converts two-sided p whenever the data are two-sided, the CSV carries both sides of each contour, the
// truncated product says when a p equals the truncation point, and an impossible correlation matrix is called that.
test.beforeEach(async ({ page }) => { await page.goto('/p-curve/index.html'); });
const combine = (page) => page.getByRole('button', { name: 'Combine p-values', exact: true });
const draw = (page) => page.getByRole('button', { name: 'Draw the plots', exact: true });

test('combine panel: decimal commas are refused, not read as p = 0 with weights 5 and 10', async ({ page }) => {
  for (const text of ['0,05\n0,10', '0,04 0,2\n0,03 0,1', 'p weight\n0,05 2\n0,10 3']) {
    await page.locator('#comb-data').fill(text);
    await combine(page).click();
    await expect(page.locator('#comb-status')).toContainText('decimal comma');
    await expect(page.locator('#comb-out')).toBeHidden();
  }
  // a genuine p of 0 with a weight, written with a decimal point, still runs and says what happens to it
  await page.locator('#comb-data').fill('0.0, 5\n0.2, 3\n0.3, 4');
  await combine(page).click();
  await expect(page.locator('#comb-status')).toContainText('Combined 3 p-values');
  await expect(page.locator('#comb-warnings')).toContainText('exactly 0');
});

test('combine panel: a p equal to the truncation point is named in the truncated product note', async ({ page }) => {
  await page.locator('#comb-data').fill('0.5\n0.8');
  await page.locator('#comb-trunc').fill('0.5');
  await combine(page).click();
  await expect(page.locator('#alm-comb tr[data-comb-row="truncated"]')).toContainText('equal to the truncation point');
});

test('combine panel: an impossible correlation matrix is called impossible and its adjusted rows are not to be trusted', async ({ page }) => {
  await page.locator('#comb-data').fill('0.01\n0.02\n0.03');
  await page.locator('#comb-R').fill('1 0.9 -0.9\n0.9 1 0.9\n-0.9 0.9 1');
  await page.locator('#comb-adjust').selectOption('nyholt');
  await combine(page).click();
  await expect(page.locator('#comb-warnings')).toContainText('Impossible correlation matrix');
  await expect(page.locator('#comb-warnings')).toContainText('not valid');
});

test('plots panel: two-sided p without sample sizes are converted to one-sided in the R code, as the page does', async ({ page }) => {
  await page.locator('#pp-sided').selectOption('two');
  await page.locator('#pp-data').fill('p sign\n0.05 +\n0.3 -\n0.8 +');
  await draw(page).click();
  await expect(page.locator('#pp-status')).toContainText('Calculated');
  const code = await page.locator('#pp-rcode').textContent();
  expect(code).toContain('p1 <- ifelse(sign > 0, p / 2, 1 - p / 2)');
  expect(code).toContain('schweder(p1,');
  expect(code).not.toContain('schweder(p,');
});

test('plots panel: the CSV has the right and the left side of every contour', async ({ page }) => {
  await page.locator('#pp-data').fill('p n\n0.01 30\n0.2 50\n0.04 80\n0.5 20');
  await draw(page).click();
  await expect(page.locator('#pp-status')).toContainText('Calculated');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#pp-csv').click()]);
  const rows = readFileSync(await dl.path(), 'utf8').trim().split('\n');
  const right = rows.filter((l) => /^albatross,contour smd = [0-9.]+,/.test(l)), left = rows.filter((l) => /^albatross,contour smd = [0-9.]+ \(left\),/.test(l));
  expect(right.length).toBeGreaterThan(0);
  expect(left.length).toBe(right.length);
  expect(Number(left[0].split(',')[4])).toBe(-Number(right[0].split(',')[4]));
});
