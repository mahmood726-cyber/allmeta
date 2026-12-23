import { test, expect } from '@playwright/test';
// The copas page's worst-case bias panel: shows what the tested module computes and leaves the main results alone.
test.setTimeout(90_000);
test('worst-case panel: values, download, stale results cleared, refusal, no console errors', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/'frame-ancestors' is ignored/.test(m.text())) errors.push(m.text()); });
  await page.goto('/copas/index.html');
  await page.waitForFunction(() => {
    const p = document.getElementById('par-panel');
    return p && p.getAttribute('data-state') !== 'fitting' && document.querySelectorAll('#summary tr').length > 0;
  }, null, { timeout: 60_000 });
  const main = () => page.evaluate(() => ['summary', 'body', 'par-summary', 'orb-random'].map((id) => document.getElementById(id).innerHTML));
  const before = await main();
  await expect(page.locator('#wc-r')).toBeDisabled();
  await page.fill('#wc-m', '5, 20');
  await page.getByRole('button', { name: 'Calculate the worst case', exact: true }).click();
  await expect(page.locator('#wc-body tr')).toHaveCount(2);
  const shown = await page.locator('#wc-body tr').first().locator('td').allTextContents();
  const want = await page.evaluate(() => {
    const rows = document.getElementById('src').value.trim().split('\n').map((l) => l.split(',').map(Number));
    const r = AlmCopasWorstCaseUI.analyse(rows.map((x) => x[0]), rows.map((x) => x[1]), 'REML', 0.95, [5]).rows[0];
    return [r.cj, r.anySelect, r.corrected].map((v) => v.toFixed(4));
  });
  expect(shown.slice(2, 5)).toEqual(want);
  await expect(page.locator('#wc-tip')).toContainText('Unpublished studies needed');
  expect(await main()).toEqual(before);
  const [r] = await Promise.all([page.waitForEvent('download'), page.locator('#wc-r').click()]);
  expect(r.suggestedFilename()).toBe('copas-worst-case.R');
  await page.locator('#src').fill('0.2, 0.1\n0.3, 0.1\n0.4, 0.2\n0.1, 0.3');
  await expect(page.locator('#wc-body tr')).toHaveCount(0);
  await page.fill('#wc-m', '1.5');
  await page.getByRole('button', { name: 'Calculate the worst case', exact: true }).click();
  await expect(page.locator('#wc-status')).toContainText('whole numbers');
  expect(errors).toEqual([]);
});
