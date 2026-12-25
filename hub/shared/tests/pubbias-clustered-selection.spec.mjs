import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
// Selection model for clustered effects: equals the tested module, cleared on edit, refuses bad input.
test.setTimeout(180_000);
test('clustered selection model panel', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/'frame-ancestors' is ignored/.test(m.text())) errors.push(m.text()); });
  await page.goto('/pubbias-tests/index.html');
  await expect(page.locator('#csel-run')).toBeVisible();
  await page.click('#csel-run');
  await expect(page.locator('#csel-status')).toContainText('Enter one row per effect');
  const src = readFileSync(new URL('./pubbias-clustered-selection.node.cjs', import.meta.url), 'utf8');
  const data = 'study,effect,variance\n' + src.match(/const D = \('([^']+)'\)/)[1].split(';').join('\n');
  await page.fill('#csel-data', data);
  await page.fill('#csel-draws', '199');
  await page.click('#csel-run');
  await expect(page.locator('#csel-body tr')).toHaveCount(3, { timeout: 120_000 });
  await expect(page.locator('#csel-status')).toContainText('in 30 clusters; 199 bootstrap samples, seed 1');
  const want = await page.evaluate((d) => {
    const f = AlmClusteredSelection.bootstrap(AlmClusteredSelectionUI.parse(d), { draws: 199, seed: 1 });
    return [f.mean.toFixed(3), f.bootstrap.mean.map((x) => x.toFixed(3)).join(' to ')];
  }, data);
  expect(want[0]).toBe('0.166');
  await expect(page.locator('#csel-body tr').first().locator('td').nth(0)).toHaveText(want[0]);
  await expect(page.locator('#csel-body tr').first().locator('td').nth(1)).toHaveText(want[1]);
  await expect(page.locator('#csel-body th').nth(2)).toHaveCSS('text-transform', 'none'); // capitals would turn λ into Λ
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#csel-r')]);
  expect(readFileSync(await d.path(), 'utf8')).toContain('library(metaselection)');
  await page.selectOption('#csel-dir', 'less');
  await expect(page.locator('#csel-body tr')).toHaveCount(0);
  await expect(page.locator('#csel-r')).toBeDisabled();
  await page.fill('#csel-data', 'A,0.2,0.04\nB,0,2,0.05');
  await page.click('#csel-run');
  await expect(page.locator('#csel-status')).toContainText('Line 2');
  expect(errors).toEqual([]);
});
