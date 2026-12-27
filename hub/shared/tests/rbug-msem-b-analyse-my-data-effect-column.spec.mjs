// Page-level check for unit/rbug-msem-b-analyse-my-data-effect-column.test.mjs (metaSEM class M9, lane B):
// pasting study, g, yi, sei (g a subgroup code 1/2) must pool yi (0.554, REML by hand: 0.553774), name the
// columns used and say that g is not used. On main 0426cb1 the page printed "Pooled effect: 1.50" (the codes).
import { test, expect } from '@playwright/test';
const ROWS = [[1.1777, 0.128], [-0.4737, 0.153], [0.7828, 0.108], [0.4744, 0.079], [0.9098, 0.117], [0.545, 0.087], [0.6333, 0.111], [0.2529, 0.063], [0.9199, 0.146], [0.5635, 0.153], [0.3501, 0.104], [0.5006, 0.136]];
test('study, g, yi, sei: yi is pooled, the columns used are named, g is reported as not used', async ({ page }) => {
  await page.goto('/analyse-my-data/index.html');
  await page.fill('#data', 'study,g,yi,sei\n' + ROWS.map((r, i) => `S${i + 1},${1 + (i % 2)},${r[0]},${r[1]}`).join('\n'));
  await page.click('#go');
  const out = page.locator('#out');
  await expect(out).toContainText('Pooled effect: 0.554');
  await expect(out).not.toContainText('Pooled effect: 1.50');
  await expect(out).toContainText('Effect column: yi; standard error column: sei.');
  await expect(out).toContainText('Column g also looks like an effect size and is not used.');
});
