// A 500-study leave-one-out forest at 170 mm / 600 dpi asks for a 4016 x 84336 canvas, past what
// the browser can allocate. EPS used to download a solid black image while saying "Downloaded 1
// file(s)". The export must refuse with a message naming SVG / a lower resolution, and write no file.
import { test, expect } from '@playwright/test';

test('influence: oversized raster export is refused, not written as a black image', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/influence/index.html');
  const rows = [];
  for (let i = 1; i <= 500; i++) {
    rows.push(`${(-0.2 + ((i * 31) % 80 - 40) * 0.01).toFixed(4)}, ${(0.1 + (i % 12) * 0.015).toFixed(4)}, Study_${String(i).padStart(3, '0')}`);
  }
  await page.evaluate((txt) => { document.getElementById('src').value = txt; document.getElementById('btn-run').click(); }, rows.join('\n'));
  await expect(page.locator('#loo-plot')).toBeVisible();
  await page.selectOption('#alm-plot-mount select[id$="-physical-width"]', '170');
  await page.selectOption('#alm-plot-mount select[id$="-resolution"]', '600');
  for (const fmt of ['eps', 'png']) {
    await page.selectOption('#alm-plot-mount select[id$="-format"]', fmt);
    let downloads = 0;
    const onDl = () => { downloads++; };
    page.on('download', onDl);
    await page.click('#alm-plot-mount button:has-text("Download Leave-one-out forest")');
    await expect(page.locator('#alm-plot-mount [role="status"]')).toContainText(/Export failed|Downloaded/, { timeout: 60_000 });
    const status = await page.textContent('#alm-plot-mount [role="status"]');
    page.off('download', onDl);
    expect(status, fmt).toMatch(/Downloaded 0 file/);
    expect(status, fmt).toMatch(/too large[\s\S]*(SVG|lower)/i);
    expect(downloads, fmt).toBe(0);
  }
  // A size that fits still exports.
  await page.selectOption('#alm-plot-mount select[id$="-resolution"]', '300');
  await page.selectOption('#alm-plot-mount select[id$="-physical-width"]', '85');
  await page.selectOption('#alm-plot-mount select[id$="-format"]', 'png');
  const dl = page.waitForEvent('download');
  await page.click('#alm-plot-mount button:has-text("Download Leave-one-out forest")');
  expect((await dl).suggestedFilename()).toMatch(/\.png$/);
});
