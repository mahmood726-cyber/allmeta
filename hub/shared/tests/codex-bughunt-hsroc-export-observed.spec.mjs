// The study table reports observed Se/Sp (with Clopper-Pearson CIs on the observed counts). The plot points,
// their tooltips and the exported CSV/JSON rows must carry the same observed proportions, not the 0.5-corrected
// model proportions (those stay in the logit columns and the model).
import { test, expect } from '@playwright/test';

const DATA = 'label,TP,FP,FN,TN\nA,10,0,0,10\nB,8,2,2,8\nC,7,3,3,7\nD,9,1,1,9\nE,6,4,4,6';

async function load(page) {
  await page.goto('/hsroc/index.html');
  await page.locator('#f-data').fill(DATA);
  await page.locator('#btn-run').click();
  await expect(page.locator('#per-study-wrap table')).toBeVisible();
}

test('plot tooltips and exported rows use the observed proportions shown in the table', async ({ page }) => {
  await load(page);
  await expect(page.locator('#per-study-wrap')).toContainText('100.0% (69.2');
  const tips = await page.locator('#sroc-host circle title').allTextContents();
  const a = tips.find(t => t.startsWith('A:'));
  const b = tips.find(t => t.startsWith('B:'));
  expect(a).toContain('Se=100.0%');
  expect(a).toContain('Sp=100.0%');
  expect(b).toContain('Se=80.0%');
  expect(b).toContain('Sp=80.0%');
  const rows = await page.evaluate(() => window.__almResults().rows);
  const A = rows.find(r => r.study === 'A'), B = rows.find(r => r.study === 'B');
  expect(A.Se).toBe(1); expect(A.Sp).toBe(1); expect(A.FPR).toBe(0);
  expect(B.Se).toBe(0.8); expect(B.Sp).toBe(0.8); expect(B.FPR).toBeCloseTo(0.2, 9);
  // model columns are still the corrected logits
  expect(A.corrected).toBe(1);
  expect(Math.abs(A.logitSe - Math.log(10.5 / 0.5))).toBeLessThan(1e-5);
});
