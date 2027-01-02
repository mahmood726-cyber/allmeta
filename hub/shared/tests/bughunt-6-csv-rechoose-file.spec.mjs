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
  writeFileSync(f, 'study,yi,sei\nA,0.1,0.1\nB,0.2,0.12\nC,0.15,0.09\n');
  let changes = 0;
  await input.evaluate(el => { window.__chg = 0; el.addEventListener('change', () => { window.__chg++; }); });
  await input.setInputFiles(f);
  await expect.poll(() => input.evaluate(el => el.value)).toBe('');
  writeFileSync(f, 'study,yi,sei\nA,0.1,0.1\nB,0.2,0.12\nC,0.15,0.09\nD,0.3,0.1\n');
  await input.setInputFiles(f);
  changes = await page.evaluate(() => window.__chg);
  expect(changes).toBe(2);
  await expect.poll(() => input.evaluate(el => el.value)).toBe('');
});
