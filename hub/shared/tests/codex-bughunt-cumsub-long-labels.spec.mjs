// Long subgroup names clipped off the left edge, and long cumulative-step labels off the right edge.
import { test, expect } from '@playwright/test';

const clippedTexts = page => page.evaluate(() => {
  const svg = document.querySelector('#svg-host svg');
  const sr = svg.getBoundingClientRect();
  return [...svg.querySelectorAll('text')].filter(t => {
    const r = t.getBoundingClientRect();
    return r.width > 0 && (r.left < sr.left - 1 || r.right > sr.right + 1);
  }).map(t => t.textContent.slice(0, 40));
});

test('long subgroup names stay inside the subgroup plot', async ({ page }) => {
  await page.goto('/cumulative-subgroup/index.html');
  const sg1 = 'High-Risk Cardiovascular Prevention Multicenter Subgroup With Prolonged Follow-Up Duration 2025';
  const sg2 = 'Low-Risk General Population Primary Prevention Multicenter Subgroup Standard Care Arm 2025';
  await page.selectOption('#f-view', 'subgroup');
  await page.fill('#f-data', [`Trial A, -0.35, 0.12, 2018, ${sg1}`, `Trial B, -0.28, 0.15, 2019, ${sg1}`,
    `Trial C, -0.10, 0.14, 2020, ${sg2}`, `Trial D, -0.05, 0.16, 2021, ${sg2}`].join('\n'));
  await page.waitForTimeout(250);
  expect(await clippedTexts(page)).toEqual([]);
  // the count stays visible and the full name is kept as a tooltip
  await expect(page.locator('#svg-host svg')).toContainText('(k=2)');
  await expect(page.locator('#svg-host svg title').first()).toBeAttached();
});

test('long cumulative step labels stay inside the cumulative plot', async ({ page }) => {
  await page.goto('/cumulative-subgroup/index.html');
  const longEng = 'International Multicenter Double-Blind Placebo-Controlled Randomized Clinical Trial Evaluating Intensive Statin Therapy';
  await page.fill('#f-data', [`${longEng} A, -0.35, 0.12, 2018, G1`, `${longEng} B, -0.28, 0.15, 2019, G1`,
    `${'W'.repeat(80)} #3, -0.10, 0.14, 2020, G1`, 'Short D, -0.05, 0.16, 2021, G1'].join('\n'));
  await page.waitForTimeout(250);
  expect(await clippedTexts(page)).toEqual([]);
  await expect(page.locator('#svg-host svg')).toContainText('Short D');
});
