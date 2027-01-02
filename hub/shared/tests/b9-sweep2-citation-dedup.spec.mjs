// B9 browser sweep 2 (25 Dec 2026): citation-dedup must refuse a threshold outside 0 to 1 and a bad year tolerance
// instead of running with it silently.
import { test, expect } from '@playwright/test';

const PAIR = 'R1,Same title here about statins,Smith J,2020,J,\nR2,Same title here about statins,Smith J,2021,J,';

async function run(page, threshold, yearTol) {
  await page.goto('/citation-dedup/index.html');
  await page.locator('#input').fill(PAIR);
  await page.locator('#threshold').fill(threshold);
  await page.locator('#year-tol').fill(yearTol);
  await page.locator('#btn-run').click();
}

test('citation-dedup: threshold -0.2 and 1.5 are refused with a message, nothing is shown', async ({ page }) => {
  for (const t of ['-0.2', '1.5']) {
    await run(page, t, '1');
    await expect(page.locator('#alm-toast')).toContainText('between 0 and 1');
    await expect(page.locator('body')).not.toContainText('Cluster of');
  }
});

test('citation-dedup: year tolerance -1 and 1.5 are refused', async ({ page }) => {
  for (const y of ['-1', '1.5']) {
    await run(page, '0.85', y);
    await expect(page.locator('#alm-toast')).toContainText('whole number of 0 or more');
  }
});

test('citation-dedup: valid settings still run (threshold 0, 1, year tolerance 0)', async ({ page }) => {
  await run(page, '0', '0');
  await expect(page.locator('#btn-export-clean')).toBeVisible();
  await run(page, '1', '1');
  await expect(page.locator('#btn-export-clean')).toBeVisible();
  await expect(page.locator('body')).toContainText('Cluster of 2');
});
