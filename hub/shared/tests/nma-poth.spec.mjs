// "How certain is this ranking? (POTH)" on the network meta-analysis page.
import { test, expect } from '@playwright/test';

async function run(page, example, extra) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/nma/index.html');
  await page.locator('#f-example').selectOption(example);
  await page.locator('#btn-example').click();
  if (extra) await extra();
  await page.locator('#btn-run').click();
  await expect(page.locator('#poth-box')).toBeVisible();
  return errors;
}
const num = async (loc, re) => Number(re.exec(await loc.textContent())[1]);

test('POTH on Senn2013 equals the engine value and its simulated twin is close; table lists every treatment', async ({ page }) => {
  const errors = await run(page, 'Senn2013', async () => { await page.locator('#f-model').selectOption('re'); });
  const shown = await num(page.locator('#poth-val'), /POTH = ([\d.]+)/);
  const expected = await page.evaluate(() => {
    const a = window.__almNmaCompute(document.getElementById('f-data').value, document.getElementById('f-ref').value, { randomCi: 'classic', tau: 'DL' }).analysis;
    const PS = window.AlmPothSubsets; return PS.poth(PS.scores(PS.pairProbs(a.random, true)));
  });
  expect(Math.abs(shown - expected)).toBeLessThan(0.006);   // shown to 2 digits
  expect(shown).toBeCloseTo(0.67, 2);                          // R: 0.668558660353419 (poth e2e reference)
  const sim = await num(page.locator('#poth-sim'), /([\d.]+)/);
  expect(Math.abs(sim - shown)).toBeLessThan(0.05);            // SUCRA from 10,000 draws vs P-score
  await expect(page.locator('#poth-loo tbody tr')).toHaveCount(10);
  await expect(page.locator('#poth-cum')).toContainText('k = 10:');
  expect(errors).toEqual([]);
});

test('a low POTH says not to call anything best; a higher one does not', async ({ page }) => {
  await run(page, 'dietaryfat', async () => { await page.locator('#f-model').selectOption('re'); });
  await expect(page.locator('#poth-msg')).toContainText('Do not describe any treatment as the best');
  await run(page, 'Dogliotti2014', async () => { await page.locator('#f-model').selectOption('re'); });
  await expect(page.locator('#poth-msg')).not.toContainText('Do not describe');
});

test('two treatments get a POTH but no leave-one-out table; no sideways scroll at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/nma/index.html');
  await page.locator('#f-data').fill('S1, A, B, -0.30, 0.10\nS2, A, B, -0.25, 0.12\nS3, A, B, -0.40, 0.15');
  await page.locator('#btn-run').click();
  await expect(page.locator('#poth-val')).toBeVisible();
  await expect(page.locator('#poth-loo')).toHaveCount(0);
  await run(page, 'Senn2013');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('the top two treatments are compared directly and the page says when they cannot be told apart', async ({ page }) => {
  await run(page, 'Dogliotti2014', async () => { await page.locator('#f-model').selectOption('re'); });
  // corpus benchmark: POTH 0.91 yet best versus second p = 0.41
  await expect(page.locator('#poth-top')).toContainText('not distinguishable at the 5% level');
  await expect(page.locator('#poth-top')).toContainText('p = 0.409');
});
