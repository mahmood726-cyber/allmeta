// Live prior sensitivity panel on bma-tau-priors.
import { test, expect } from '@playwright/test';
async function open(page) {
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/bma-tau-priors/index.html');
  await page.locator('#btn-run').click();
  await expect(page.locator('#psens-fam')).toBeVisible();
  return errors;
}
test('panel appears after Run BMA, gives the posterior for the chosen prior, and updates when the prior changes', async ({ page }) => {
  const errors = await open(page);
  await page.locator('#psens-fam').selectOption('halfCauchy');
  await page.locator('#psens-scale').evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, String(Math.log10(0.5)));
  await expect(page.locator('#psens-out')).toContainText('Posterior mean -0.36');
  await expect(page.locator('#psens-out')).toContainText('95% CrI -0.54');
  await page.locator('#psens-mu').selectOption('normal');
  await page.locator('#psens-sd').fill('0.1');
  await expect(page.locator('#psens-out')).not.toContainText('Posterior mean -0.36');
  expect(errors).toEqual([]);
});
test('the numbers are the exact R-checked ones: half-Cauchy(0.5), flat effect prior on the page example equals the main panel engine', async ({ page }) => {
  await open(page);
  const main = await page.evaluate(() => window.__almLastBMA().perModel.find(m => m.name === 'halfCauchy(0.5)').muHat);
  const live = await page.evaluate(() => window.AlmPriorSens.fit(window.__almRCheckInputs().rows.map(r => r.yi), window.__almRCheckInputs().rows.map(r => r.vi), { family: 'halfCauchy', scale: 0.5 }).mean);
  expect(Math.abs(main - live)).toBeLessThan(1e-7);
});
test('sensitivity curve and tipping points: drawn, with a tipping point listed when the conclusion changes', async ({ page }) => {
  const errors = await open(page);
  await page.locator('#src').fill('A, 0.62, 0.05\nB, 0.15, 0.04\nC, 0.48, 0.06\nD, -0.05, 0.03\nE, 0.33, 0.05');
  await page.locator('#btn-run').click();
  await page.locator('#psens-curve').click();
  await expect(page.locator('#psens-curve-out svg')).toBeVisible();
  await expect(page.locator('#psens-curve-out')).toContainText('interval starts to include 0');
  await expect(page.locator('#psens-curve-out')).toContainText('0.26');
  expect(errors).toEqual([]);
});
test('refuses cleanly with fewer than 2 studies and no sideways scroll on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const errors = await open(page);
  // the page itself already scrolls sideways at 390 px on main (the studies panel, 478 px); this panel must not add to it
  await page.locator('#psens-curve').click();
  expect(await page.evaluate(() => { const r = document.getElementById('psens-mount').getBoundingClientRect(); return r.right <= window.innerWidth + 1 && r.width > 0; })).toBe(true);
  await page.locator('#src').fill('A, 0.5, 0.1');
  await page.locator('#btn-run').click();
  await expect(page.locator('#psens-mount')).toContainText('at least 2 studies');
  expect(errors).toEqual([]);
});
