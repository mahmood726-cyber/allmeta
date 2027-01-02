import { test, expect } from '@playwright/test';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const B = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

// A browser fires no change event when the same file is chosen twice in a row. After a file with a fault is corrected
// and saved under the same name, choosing it again did nothing, so the corrected file could not be loaded.
test('the shared CSV upload lets the same file be chosen again after it was read', async ({ page }) => {
  await page.goto(B + '/influence/index.html');
  const input = page.locator('.alm-csv input[type=file]').first();
  const dir = mkdtempSync(join(tmpdir(), 'csv6-'));
  const f = join(dir, 'studies.csv');
  writeFileSync(f, 'study,yi,vi\nA,0.1,0.1\nB,0.2,0.12\nC,0.15,0.09\n');
  await input.evaluate(el => { window.__chg = 0; el.addEventListener('change', () => { window.__chg++; }); });
  const choose = async () => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), input.click()]); await fc.setFiles(f); };
  await choose();
  await expect.poll(() => page.evaluate(() => window.__chg)).toBe(1);
  expect(await input.evaluate(el => el.files[0].name)).toBe('studies.csv');   // the name stays visible after loading
  await expect(page.locator('#src')).toHaveValue(/C/);
  writeFileSync(f, 'study,yi,vi\nA,0.1,0.1\nB,0.2,0.12\nC,0.15,0.09\nD,0.3,0.1\n');
  await choose();
  await expect.poll(() => page.evaluate(() => window.__chg)).toBe(2);
  await expect(page.locator('#src')).toHaveValue(/0\.3/);   // the corrected file is the one on the page
});
