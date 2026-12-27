// B10 sweep 2 (25 Dec 2026): the per-design table and plot of nma-global-inconsistency printed an untyped design as the two
// treatment names run together ("metfplac"). Names that share letters could not be told apart. Typed labels are unchanged.
import { test, expect } from '@playwright/test';
const ROWS = 'metf, plac, -1.9, 0.1414\nmetf, plac, -0.82, 0.0992\nrosi, plac, -1.34, 0.1435\nrosi, metf, -0.14, 0.2239\nmetf, acar, -0.2, 0.3579\nacar, plac, -0.8, 0.1432';
test('per-design table and plot name an untyped design as "A vs B"', async ({ page }) => {
  await page.goto(new URL('/nma-global-inconsistency/', test.info().project.use.baseURL).href);
  await page.waitForFunction(() => !!window._almLastNgi);
  await page.locator('#src').fill(ROWS);
  await page.locator('#btn-run').click();
  await expect(page.locator('#per-body tr')).toHaveCount(5);
  const cells = await page.locator('#per-body tr td:first-child').allInnerTexts();
  expect(cells).toContain('metf vs plac');
  expect(cells).toContain('rosi vs metf');
  expect(cells.some(c => /^(metfplac|rosimetf|metfacar|acarplac|rosiplac)$/.test(c))).toBe(false);
  const plot = await page.locator('#plot').innerHTML();
  expect(plot).toContain('metf vs plac');
  expect(await page.evaluate(() => window._almLastNgi().designResiduals.map(d => d.design))).toContain('metfplac');
});
test('a typed design label is shown as typed', async ({ page }) => {
  await page.goto(new URL('/nma-global-inconsistency/', test.info().project.use.baseURL).href);
  await page.waitForFunction(() => !!window._almLastNgi);
  await page.locator('#src').fill('A, B, -0.3, 0.1, AB\nA, B, -0.25, 0.12, AB\nA, C, -0.4, 0.1, AC\nB, C, -0.2, 0.1, BC');
  await page.locator('#btn-run').click();
  const cells = await page.locator('#per-body tr td:first-child').allInnerTexts();
  expect(cells).toEqual(['AB', 'AC', 'BC']);
});
