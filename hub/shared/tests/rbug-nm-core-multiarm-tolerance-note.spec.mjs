// [R-package bug bench, lane nm-core] nma page: the multi-arm consistency rule is netmeta's absolute 0.001
// (kept). When a study's verdict is due to the unit the outcome is written in, the page says so in its Notes
// (accepted case) or in the refusal (refused case). See unit/rbug-nm-core-multiarm-tolerance.test.mjs.
import { test, expect } from '@playwright/test';

const net = (dev, s) => [
  ['s1', 'A', 'B', 1.0, 0.3], ['s1', 'A', 'C', 2.0, 0.3], ['s1', 'B', 'C', 1.0 - dev, 0.3],
  ['s2', 'A', 'B', 0.9, 0.2], ['s3', 'B', 'C', 1.1, 0.2], ['s4', 'A', 'C', 2.1, 0.25],
].map(([st, a, b, y, se]) => [st, a, b, y * s, se * s].join(', ')).join('\n');

async function run(page, text) {
  await page.goto('/nma/index.html');
  await page.locator('#f-data').fill(text);
  await page.locator('#btn-run').click();
  return page.locator('#warn-banner');
}

test('a grossly inconsistent three-arm study accepted only because of the unit: fitted, with a visible note', async ({ page }) => {
  const banner = await run(page, net(0.5, 1e-3));
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("study 's1'");
  await expect(banner).toContainText('of its smallest standard error');
  await expect(banner).toContainText('0.001');
});

test('a consistent study in the same small unit: no such note', async ({ page }) => {
  const banner = await run(page, net(0, 1e-3));
  await expect(banner).not.toContainText('smallest standard error');
});

test('a study agreeing to 4 significant figures refused only because of the unit: the refusal says so', async ({ page }) => {
  const banner = await run(page, net(0.0005, 1e3));
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('inconsistent treatment effects');
  await expect(banner).toContainText("of the study's smallest standard error");
});
