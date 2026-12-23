import { test, expect } from '@playwright/test';
// Cluster wild bootstrap panel of rve-meta: shows what the tested module computes and leaves the main table alone.
test.setTimeout(120_000);
test('bootstrap panel: joint test, interval, download, cleared on refit, refusals, no console errors', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/'frame-ancestors' is ignored/.test(m.text())) errors.push(m.text()); });
  await page.goto('/rve-meta/index.html');
  await page.click('#btn-example-small');
  await expect(page.locator('#meta-row')).toContainText('m = 5 clusters');
  const main = () => page.evaluate(() => document.getElementById('coef-body').innerHTML);
  const before = await main();
  await expect(page.locator('#cwb-draws')).toBeDisabled();
  await page.click('#cwb-run');
  const want = await page.evaluate(() => {
    const rows = document.getElementById('src').value.trim().split('\n').map((l) => l.split(',').map((s) => s.trim()));
    return AlmRveCwb.test(rows.map((r) => ({ cluster: r[0], yi: +r[1], vi: +r[2], X: [1, +r[3], +r[4]] })), [1, 2], null, { rho: 0.8 }).p;
  });
  await expect(page.locator('#cwb-p')).toHaveAttribute('data-p', String(want));
  await expect(page.locator('#cwb-out')).toContainText('all 16 distinct sign patterns of 5 clusters');
  await expect(page.locator('#cwb-out')).toContainText('cannot reach 5% significance');
  const [r] = await Promise.all([page.waitForEvent('download'), page.click('#cwb-r')]);
  expect(r.suggestedFilename()).toBe('rve-wild-bootstrap.R');
  await page.locator('#cwb-coefs input').nth(2).uncheck();
  await page.click('#cwb-run');
  await expect(page.locator('#cwb-ci')).toContainText('no lower limit');
  await page.locator('#cwb-coefs input').nth(1).uncheck();
  await page.click('#cwb-run');
  await expect(page.locator('#cwb-out [role=alert]')).toContainText('Choose at least one');
  expect(await main()).toEqual(before);

  await page.click('#btn-example');                                            // 39 studies: random patterns
  await expect(page.locator('#meta-row')).toContainText('m = 39 clusters');
  await expect(page.locator('#cwb-out')).toBeEmpty();
  await page.fill('#cwb-draws', '12');
  await page.click('#cwb-run');
  await expect(page.locator('#cwb-out [role=alert]')).toContainText('whole number from 199');
  await page.fill('#cwb-draws', '499');
  await page.click('#cwb-run');
  await expect(page.locator('#cwb-out')).toContainText('499 random sign patterns, seed 1');

  await page.selectOption('#f-model', 'HIER');
  await page.click('#btn-run');
  await expect(page.locator('#cwb-body')).toContainText('CORR) model only');
  expect(errors).toEqual([]);
});
