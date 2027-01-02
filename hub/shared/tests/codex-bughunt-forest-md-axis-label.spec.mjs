/** Forest plot: the default axis label follows the effect measure; a label the user typed stays. */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

async function open(page) {
  await page.goto(ALM_BASE_URL + '/forest-plot/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(800);
}
const svgText = page => page.locator('#svg-host svg').first().evaluate(s => s.textContent);

test('choosing Mean difference replaces the untouched "Effect (log scale)" axis label', async ({ page }) => {
  await open(page);
  expect(await svgText(page)).toContain('Effect (log scale)');
  await page.selectOption('#f-measure', 'MD');
  await page.waitForTimeout(400);
  const t = await svgText(page);
  expect(t).not.toContain('log scale');
  expect(t).toContain('Mean difference');
  await expect(page.locator('#f-effect')).toHaveValue('Mean difference');
  // ratio measure and back: the default returns
  await page.selectOption('#f-measure', 'OR');
  await page.waitForTimeout(400);
  expect(await svgText(page)).toContain('Effect (log scale)');
});

test('a label the user typed is kept when the measure changes', async ({ page }) => {
  await open(page);
  await page.fill('#f-effect', 'Change in HbA1c (%)');
  await page.waitForTimeout(300);
  await page.selectOption('#f-measure', 'MD');
  await page.waitForTimeout(400);
  await expect(page.locator('#f-effect')).toHaveValue('Change in HbA1c (%)');
  expect(await svgText(page)).toContain('Change in HbA1c (%)');
});
