// HTA Pro: buttons that have no action in this build must be shown as unavailable, not as live controls that do nothing.
import { test, expect } from '@playwright/test';

const DEAD = ['btn-add-new-studies', 'btn-assess-cheers', 'btn-assess-grade', 'btn-assess-rob2', 'btn-assess-robins',
  'btn-extract-pico', 'btn-generate-prisma', 'btn-export-prisma-svg', 'btn-generate-report', 'btn-generate-rob-summary',
  'btn-import-3level-data', 'btn-import-cnma-data', 'btn-import-dr-data', 'btn-import-mv-data',
  'btn-screen-abstracts', 'btn-train-model', 'btn-update-living'];

test('HTA: controls without an action are disabled and say so', async ({ page }) => {
  await page.goto('/HTA/index.html');
  for (const id of DEAD) {
    const b = page.locator('#' + id);
    await expect(b, id).toBeDisabled();
    await expect(b, id).toHaveAttribute('title', /Not available/);
  }
});

// These two are wired by HTA/src/ui/advancedSynthesis.js under a built id (`btn-import-${kind}-data`), so a search for the id finds nothing.
for (const [kind, section] of [['ma', 'meta-methods'], ['nma', 'nma']]) test(`HTA: Import Data (${kind}) stays live and opens a file chooser`, async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('hta_tutorial_seen', 'true'); localStorage.setItem('hta-tutorial-completed', 'true'); });
  await page.goto('/HTA/index.html');
  await page.waitForFunction(() => !!window.advancedUI?.synthesis);
  await page.getByRole('button', { name: 'Load demo model', exact: true }).click();
  await page.locator(`[data-section="${section}"]`).first().click();
  const button = page.locator(`#btn-import-${kind}-data`);
  await expect(button).toBeEnabled();
  const chooser = page.waitForEvent('filechooser', { timeout: 5000 });
  await button.click({ timeout: 5000 });
  expect(await chooser).toBeTruthy();
});
