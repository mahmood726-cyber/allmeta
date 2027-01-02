import { test, expect } from '@playwright/test';

test('reporting-bias: empty study counts are not shown as a 0.0% linkage rate', async ({ page }) => {
  await page.goto('/reporting-bias/');
  for (const id of ['n-ident', 'n-incl', 'n-miss']) await page.fill('#' + id, '');
  const out = await page.locator('#denom-out').innerText();
  expect(out).not.toMatch(/0\.0%/);
  expect(out).toMatch(/not computed/i);
  // And the exported JSON does not carry a 0% rate either.
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-json')]);
  const j = JSON.parse(await (await import('fs')).promises.readFile(await dl.path(), 'utf8'));
  expect(j.denominator).toBeNull();
});
