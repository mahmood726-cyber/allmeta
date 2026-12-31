import { test, expect } from '@playwright/test';
// The optional sampling status must not print 17-digit floats.
test('gosh optional sampling: mean estimate and mean I2 are shown to bounded precision', async ({ page }) => {
  await page.goto('/gosh/index.html');
  await page.locator('#src').fill('0.2,0.1,A\n0.3,0.2,B\n0.6,0.15,C\n0.1,0.25,D');
  await page.locator('#btn-run').click();
  await page.locator('#alm-parity-p30 summary').click();
  await page.locator('#p30-draws').fill('10');
  await page.locator('#p30-seed').fill('42');
  await page.locator('#p30-run').click();
  const text = await page.locator('#p30-status').innerText();
  const est = text.match(/Mean estimate: (\S+)/)[1], i2 = text.match(/Mean I2: (\S+)%/)[1];
  expect(est.replace(/[-.]/g, '').replace(/^0+/, '').length).toBeLessThanOrEqual(6);
  expect(i2.replace(/[-.]/g, '').replace(/^0+/, '').length).toBeLessThanOrEqual(6);
  expect(Math.abs(Number(est) - 0.36291783574909364)).toBeLessThan(1e-5);
  expect(Math.abs(Number(i2) - 36.13609156174463)).toBeLessThan(1e-3);
});
