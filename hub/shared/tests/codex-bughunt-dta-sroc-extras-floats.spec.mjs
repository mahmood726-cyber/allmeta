// The extras panel must show estimates to a readable precision (not 16-digit floats) while the exported
// JSON keeps full precision.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('extras results are displayed rounded; the exported JSON keeps full precision', async ({ page }) => {
  await page.goto('/dta-sroc/index.html');
  await expect(page.locator('#plus-example option')).toHaveCount(28, { timeout: 60000 });
  await page.locator('#plus-load').click();
  await expect(page.locator('#plus-results [data-value=studies]')).toHaveText('30');
  const shown = await page.locator('#plus-results [data-value]').allTextContents();
  expect(shown.length).toBeGreaterThan(10);
  for (const t of shown) expect(t, 'long float on screen: ' + t).not.toMatch(/\d\.\d{7,}/);
  const sens = await page.locator('#plus-results [data-value="prediction.sens"]').textContent();
  expect(sens).toMatch(/^0\.\d{3}$/);
  const dl = page.waitForEvent('download');
  await page.locator('#plus-export').click();
  const j = JSON.parse(readFileSync(await (await dl).path(), 'utf8'));
  expect(String(j.prediction.sens)).toMatch(/\.\d{10,}/);        // full precision kept in the export
  expect(Number(sens)).toBeCloseTo(j.prediction.sens, 3);       // and the screen is its rounding
  for (const [i, k] of [[0, 'estimate'], [0, 'se'], [1, 'lo']]) {
    const t = await page.locator(`#plus-results [data-value="coefficients.${i}.${k}"]`).textContent();
    expect(Number(t)).toBeCloseTo(j.coefficients[i][k], 4);
  }
});

test('a very small p-value keeps its size, a rounding residue in a coefficient does not', async ({ page }) => {
  await page.goto('/dta-sroc/index.html');
  expect(await page.evaluate(() => [window.AlmDTAPlusUI.show(3.2e-20, 4, true), window.AlmDTAPlusUI.show(3.2e-20, 4)])).toEqual(['3.2e-20', '0.0000']);
});
