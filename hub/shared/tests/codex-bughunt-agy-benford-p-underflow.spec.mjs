// Bughunt: when the chi-squared(8) p-value underflows to exactly 0, the verdict, the p stat card and the Methods text
// printed "0.0e+0". An underflowed p is shown as "< 0.0001" (the form the other pages use).
import { test, expect } from '@playwright/test';
test('an underflowed chi-squared p is shown as "< 0.0001", never "0.0e+0"', async ({ page }) => {
  await page.goto(new URL('/benford-screen/', test.info().project.use.baseURL).href);
  const big = [];
  for (let d = 1; d <= 9; d++) for (let i = 0; i < 600; i++) big.push(d * 1000 + i);
  await page.fill('#f-data', big.join(' '));
  await page.click('#btn-run');
  await expect(page.locator('#result .verdict')).toContainText('DEVIATES');
  expect(await page.evaluate(() => window.__lastBenford.chi2p)).toBe(0);
  const verdict = await page.locator('#result .verdict').innerText();
  const card = (await page.locator('#result .stat').last().innerText()).replace(/\s+/g, ' ');
  const mp = (await page.locator('section:has-text("Methods and results")').last().innerText());
  expect(verdict).toMatch(/p < 0\.0001 —/);
  expect(card).toContain('< 0.0001');
  expect(mp).toMatch(/chi-squared was 2169\.2, p < 0\.0001\./);
  for (const t of [verdict, card, mp]) expect(t).not.toMatch(/0\.0e\+0/);
});
test('a small but representable p keeps its exponent form', async ({ page }) => {
  await page.goto(new URL('/benford-screen/', test.info().project.use.baseURL).href);
  const out = await page.evaluate(() => {
    const v = []; for (let d = 1; d <= 9; d++) for (let i = 0; i < 40; i++) v.push(d * 1000 + i);
    const r = window.AlmBenford.analyze(v); return { p: r.chi2p, verdict: r.verdict };
  });
  expect(out.p).toBeGreaterThan(0);
  expect(out.p).toBeLessThan(1e-4);
  expect(out.verdict).toMatch(/p=\d\.\de-\d+ —/);
});
