// km-reconstructor recalculates when the method, scale, source or anchors change, but not when the digitized curve,
// the at-risk table or the reported total events are edited: the cards, the overlay, the IPD download and the R script
// then still belong to the earlier input with nothing saying so. The page must mark them until "Reconstruct" is pressed.
import { test, expect } from '@playwright/test';

const NOTE = '.alm-stale-note';
const TEXT = 'the results below are for the earlier input';

test('km-reconstructor: edits to curve, at-risk table or total events mark the reconstruction as out of date', async ({ page }) => {
  await page.goto('/km-reconstructor/index.html');
  const note = page.locator(NOTE).filter({ hasText: TEXT, visible: true });
  await expect(page.locator('#c-n')).toHaveText('200');
  await page.click('#btn-run');
  await expect(note).toHaveCount(0);
  const risk = await page.inputValue('#risk');
  await page.fill('#risk', '0, 100\n12, 50');
  await expect(page.locator('#c-n')).toHaveText('200');   // still the earlier reconstruction
  await expect(note).toHaveCount(1);
  await page.fill('#risk', risk);                         // put back: the results are right again
  await expect(note).toHaveCount(0);
  const curve = await page.inputValue('#curve');
  await page.fill('#curve', curve.replace('3, 0.95', '3, 0.90'));
  await expect(note).toHaveCount(1);
  await page.click('#btn-run');
  await expect(note).toHaveCount(0);
  await page.fill('#tot-events', '90');
  await expect(note).toHaveCount(1);
  await page.click('#btn-run');
  await expect(note).toHaveCount(0);
});
