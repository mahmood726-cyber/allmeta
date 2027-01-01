// Bughunt: 0 / 0 / 0 study counts printed "0.0% linkage rate" and "0.0% ... missing" (0 ÷ 0 shown as a number).
import { test, expect } from '@playwright/test';
const go = async (page) => { await page.goto(new URL('/reporting-bias/', test.info().project.use.baseURL).href); };
const set = async (page, a, b, c) => {
  await page.locator('#n-ident').fill(a); await page.locator('#n-incl').fill(b); await page.locator('#n-miss').fill(c);
  await page.locator('#n-miss').dispatchEvent('input');
};
test('0 / 0 / 0 counts are refused, not shown as 0.0%', async ({ page }) => {
  await go(page);
  await set(page, '0', '0', '0');
  const t = await page.locator('#denom-out').innerText();
  expect(t).toMatch(/Not computed/);
  expect(t).not.toMatch(/0\.0%/);
  expect(await page.evaluate(() => window.__denom)).toBeNull();
});
test('valid counts are unchanged', async ({ page }) => {
  await go(page);
  const t = await page.locator('#denom-out').innerText();
  expect(t).toMatch(/63\.6%\s+linkage rate \(included ÷ denominator 22\)/);
  await set(page, '0', '3', '0');
  expect(await page.locator('#denom-out').innerText()).toMatch(/100\.0%\s+linkage rate \(included ÷ denominator 3\)/);
});
