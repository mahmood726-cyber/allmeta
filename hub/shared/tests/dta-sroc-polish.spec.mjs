import { test, expect } from '@playwright/test';
// sim1004 from benchmark/beyond-r/dta-optimiser: mada stops 0.008 log-lik short of the REML optimum.
import fs from 'node:fs';
const c = JSON.parse(fs.readFileSync(new URL('../../../benchmark/beyond-r/dta-optimiser/corpus.json', import.meta.url))).find(x => x.id === 'sim1004');
const data = c.rows.map((r, i) => `S${i + 1}, ${r.join(', ')}`).join('\n');
test('polish is off by default and, when switched on, reports a higher log-likelihood on a dataset where mada stops short', async ({ page }) => {
  await page.goto('/dta-sroc/index.html');
  await page.locator('#f-data').fill(data);
  await expect(page.locator('#f-polish')).toHaveValue('');
  await page.locator('#btn-run').click();
  await expect(page.locator('#warn-banner')).not.toContainText('Optimiser polish');
  await page.locator('#f-polish').selectOption('on');
  await page.locator('#btn-run').click();
  await expect(page.locator('#warn-banner')).toContainText(/higher log-likelihood than mada.*gain 0\.00\d+/);
  await page.locator('#f-polish').selectOption('');
  await expect(page.locator('#warn-banner')).not.toContainText('Optimiser polish');
});
