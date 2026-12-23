// HTA Pro: buttons that have no action in this build must be shown as unavailable, not as live controls that do nothing.
import { test, expect } from '@playwright/test';

const DEAD = ['btn-add-new-studies', 'btn-assess-cheers', 'btn-assess-grade', 'btn-assess-rob2', 'btn-assess-robins',
  'btn-extract-pico', 'btn-generate-prisma', 'btn-export-prisma-svg', 'btn-generate-report', 'btn-generate-rob-summary',
  'btn-import-3level-data', 'btn-import-cnma-data', 'btn-import-dr-data', 'btn-import-ma-data', 'btn-import-mv-data',
  'btn-import-nma-data', 'btn-screen-abstracts', 'btn-train-model', 'btn-update-living'];

test('HTA: controls without an action are disabled and say so', async ({ page }) => {
  await page.goto('/HTA/index.html');
  for (const id of DEAD) {
    const b = page.locator('#' + id);
    await expect(b, id).toBeDisabled();
    await expect(b, id).toHaveAttribute('title', /Not available/);
  }
});
