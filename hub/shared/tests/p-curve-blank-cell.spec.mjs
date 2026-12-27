import { test, expect } from '@playwright/test';
// p-curve page, p-uniform* and hybrid panels: a blank cell was dropped and the cells before it moved into its place, so
// "Smith, 2010, 0.42, , c" was analysed as effect 2010 with variance 0.42. Such a line is refused by number.
const PST = ['Jones, 2012, 0.10, 0.04', 'Lee, 2013, 0.60, 0.05', 'Kim, 2014, 0.05, 0.03', 'Diaz, 2015, 0.55, 0.04'];
const HYB = ['Jones, 2012, 0.60, 0.04, c', 'Lee, 2013, 0.10, 0.05, r', 'Kim, 2014, 0.55, 0.03, c'];
test.beforeEach(async ({ page }) => { await page.goto('/p-curve/index.html'); });

async function refused(page, p, lines, sep) {
  await page.evaluate((id) => { const d = document.getElementById(id).closest('details'); if (d) d.open = true; }, `${p}-data`);
  await page.fill(`#${p}-data`, lines.map((l) => (sep === ',' ? l : l.split(',').map((t) => t.trim()).join(sep))).join('\n'));
  await page.click(`#${p}-run`);
  await expect(page.locator(`#${p}-status`)).toContainText(/Refused: line 2 .*has an empty cell/);
  await expect(page.locator(`#${p}-out`)).toBeHidden();
}

test('p-uniform*: a line with a blank effect or variance is refused, never read from the neighbouring column', async ({ page }) => {
  for (const sep of [',', ';', '\t']) for (const bad of ['Smith, 2010, 0.42,', 'Smith, 2010, , 0.04']) await refused(page, 'pst', [PST[0], bad, ...PST.slice(1)], sep);
  await page.fill('#pst-data', PST.join('\n')); await page.click('#pst-run');
  await expect(page.locator('#pst-status')).toContainText('p-uniform* fitted to 4 studies');
});

test('hybrid: a line with a blank effect, variance or type is refused', async ({ page }) => {
  for (const sep of [',', ';', '\t']) for (const bad of ['Smith, 2010, 0.42, , c', 'Smith, 2010, , 0.04, c', 'Smith, 2010, 0.42, 0.04,']) await refused(page, 'hyb', [HYB[0], bad, ...HYB.slice(1)], sep);
  await page.fill('#hyb-data', HYB.join('\n')); await page.click('#hyb-run');
  await expect(page.locator('#hyb-status')).toContainText('Hybrid method fitted to 2 conventional studies and 1 replication');
});

test('a blank cell among the label columns is still accepted', async ({ page }) => {
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  await page.fill('#pst-data', ['Smith, , 0.42, 0.04', ...PST].join('\n')); await page.click('#pst-run');
  await expect(page.locator('#pst-status')).toContainText('p-uniform* fitted to 5 studies');
});
