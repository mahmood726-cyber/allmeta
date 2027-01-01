// Numerical residue (-2.5e-16) must not print as "-0.00" / "-0.000" in the influence table.
import { test, expect } from '@playwright/test';

async function run(page, rows) {
  await page.goto('/influence/index.html');
  await page.locator('#src').fill(rows.join('\n'));
  await page.locator('#btn-run').click();
  await expect(page.locator('#diag-table')).toContainText('S0');
}

test('five identical studies: ZI and DFFITS show no minus sign on residue', async ({ page }) => {
  await run(page, Array.from({ length: 5 }, (_, i) => `0.2, 0.1, S${i}`));
  const table = await page.locator('#diag-table').innerText();
  expect(table).not.toMatch(/-0\.0+(?![0-9])/);
});
