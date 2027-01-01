// Bughunt: P(θ < c) printed "0.000" for a threshold more than 37 SD below the posterior mean (the normal CDF is clamped to 0 there),
// while the page promises never to print a posterior probability as 0.000 or 1.000.
import { test, expect } from '@playwright/test';
async function card(page, c) {
  await page.locator('#f-threshold').fill(String(c));
  await page.locator('#f-threshold').dispatchEvent('input');
  return (await page.getByText(/^P\(θ < /i).first().locator('xpath=..').innerText()).replace(/\s+/g, ' ').toLowerCase();
}
test('a far-left threshold shows "< 0.001", not "0.000"; a far-right one "> 0.999"', async ({ page }) => {
  await page.goto(new URL('/bayesian-ma/', test.info().project.use.baseURL).href);
  await page.waitForSelector('#f-threshold');
  const left = await card(page, -5);
  expect(left).toContain('p(θ < -5.00)');
  expect(left).toContain('< 0.001');
  expect(left).not.toMatch(/\b0\.000\b/);
  const right = await card(page, 5);
  expect(right).toContain('> 0.999');
});
test('ordinary tail values and an exact-zero ROPE keep their numbers', async ({ page }) => {
  await page.goto(new URL('/bayesian-ma/', test.info().project.use.baseURL).href);
  await page.waitForSelector('#f-threshold');
  const mid = await card(page, -0.2);
  expect(mid).toMatch(/p\(θ < -0\.20\)\s*0\.\d{3}/);
  await page.locator('#f-rope').fill('0');
  await page.locator('#f-rope').dispatchEvent('input');
  const rope = (await page.getByText(/^P\(\|θ\| < 0\.00\)/i).first().locator('xpath=..').innerText()).replace(/\s+/g, ' ').toLowerCase();
  expect(rope).toContain('0.000');
  expect(rope).not.toContain('< 0.001');
});
