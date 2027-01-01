// After "Clear all" the Bucher chart-download buttons downloaded a blank (empty <svg>) file.
import { test, expect } from '@playwright/test';
test('Bucher: chart download after Clear all writes no file', async ({ page }) => {
  await page.goto(new URL('/bucher/index.html', test.info().project.use.baseURL).href);
  await page.waitForFunction(() => !!window._almLastBucher);
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.locator('dialog[data-role="confirm-clear"] button[value="confirm"]').click();
  await expect(page.locator('#plot')).toBeEmpty();
  for (const fmt of ['svg', 'png']) {
    let got = null;
    page.once('download', d => { got = d.suggestedFilename(); });
    await page.locator('#alm-chart-mount button[data-fmt="' + fmt + '"]').click({ force: true });
    await page.waitForTimeout(1200);
    expect(got, fmt + ' download of an empty plot').toBeNull();
    page.removeAllListeners('download');
  }
});
test('Bucher: chart download still works for a drawn plot', async ({ page }) => {
  await page.goto(new URL('/bucher/index.html', test.info().project.use.baseURL).href);
  await page.waitForFunction(() => !!window._almLastBucher);
  const dl = page.waitForEvent('download', { timeout: 8000 });
  await page.locator('#alm-chart-mount button[data-fmt="svg"]').click({ force: true });
  expect((await dl).suggestedFilename()).toMatch(/bucher-forest.*\.svg/);
});
