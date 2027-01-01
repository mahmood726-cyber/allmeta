// Shared plot-export: a plot entry whose <svg> host holds no drawn children (after Clear all) downloaded a blank white SVG
// and reported "Downloaded 1 file(s)". It must refuse instead.
import { test, expect } from '@playwright/test';
for (const slug of ['limit-ma', 'mh-peto', 'proportion-ma', 'gosh']) {
  test(`${slug}: plot download after Clear all writes no blank file`, async ({ page }) => {
    await page.goto(`/${slug}/index.html`);
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'Clear all' }).click();
    await page.locator('dialog[data-role="confirm-clear"] button[value="confirm"]').click();
    await page.waitForTimeout(450);
    const mount = page.locator('#alm-plot-mount');
    await mount.locator('select').first().selectOption('svg');
    let got = null;
    page.on('download', d => { got = d.suggestedFilename(); });
    await mount.locator('button').last().click();
    await page.waitForTimeout(1200);
    expect(got).toBeNull();
    await expect(mount.locator('[role="status"]')).toContainText('Export failed');
    await expect(mount.locator('[role="status"]')).not.toContainText('Downloaded 1 file');
  });
}
test('limit-ma: plot download of a drawn plot still works', async ({ page }) => {
  await page.goto('/limit-ma/index.html');
  await page.waitForTimeout(600);
  const mount = page.locator('#alm-plot-mount');
  await mount.locator('select').first().selectOption('svg');
  const dl = page.waitForEvent('download', { timeout: 8000 });
  await mount.locator('button').last().click();
  expect((await dl).suggestedFilename()).toMatch(/\.svg$/);
});
