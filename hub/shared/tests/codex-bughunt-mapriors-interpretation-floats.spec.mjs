// mapriors, RBesT-model mode: the Interpretation prose must show the mixture components at display precision,
// not the raw JSON of 16-digit floats. Exports keep full precision.
import { test, expect } from '@playwright/test';

test('interpretation shows rounded mixture parameters', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/mapriors/index.html');
  await expect(page.locator('#metricsGrid')).toContainText('Robust mixture', { timeout: 90000 });
  const text = await page.locator('#interpContent').innerText();
  expect(text).toContain('MAP mixture');
  expect(text).not.toMatch(/\d\.\d{7,}/);
  expect(text).not.toContain('"w"');
  expect(text).toMatch(/\bw = 0\.\d{1,6}/);
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('button[onclick="exportReport()"]')]);
  const csv = (await import('node:fs')).readFileSync(await file.path(), 'utf8');
  expect(csv).toMatch(/\d\.\d{10,}/);
});
