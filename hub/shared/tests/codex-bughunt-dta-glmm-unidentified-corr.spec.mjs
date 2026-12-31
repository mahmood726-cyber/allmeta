// With no study reporting BOTH diseased and non-diseased participants, the likelihood is flat in the
// between-study correlation (it is not identified). The page must refuse, not print "0.0000".
import { test, expect } from '@playwright/test';

async function run(page, rows) {
  await page.goto('/dta-glmm/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  await page.locator('#f-data').fill(rows);
  await page.locator('#btn-run').click();
}

test('studies that each report only one group are refused (correlation unidentified)', async ({ page }) => {
  await run(page, 'study,TP,FN,FP,TN\nA,80,20,0,0\nB,70,30,0,0\nC,0,0,10,90\nD,0,0,25,75');
  await expect(page.locator('#result')).toContainText('No result');
  await expect(page.locator('#result')).toContainText(/both/i);
  await expect(page.locator('#tbl-main')).toHaveCount(0);
  await expect(page.locator('#btn-csv')).toBeDisabled();
});

test('one paired study among one-group studies still fits', async ({ page }) => {
  await run(page, 'study,TP,FN,FP,TN\nA,80,20,0,0\nB,70,30,0,0\nC,0,0,10,90\nD,0,0,25,75\nE,40,10,5,45');
  await expect(page.locator('#tbl-main')).toBeVisible();
});
