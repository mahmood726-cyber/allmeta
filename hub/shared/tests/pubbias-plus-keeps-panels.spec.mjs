// pubbias-tests: "Run PET-PEESE and leave-one-out" pressed "Run analysis" itself, which emptied the trim-and-fill,
// regression, selection-model, excess-significance and fixed-weights panels although the studies had not changed.
// They must stay for the same studies, and still be emptied when the studies did change.
import { test, expect } from '@playwright/test';

const PANELS = ['tfo', 'rtv', 'selp', 'tes', 'fixw'];
const CLEARED = 'Not calculated for the current input.';

async function runPanels(page) {
  await page.goto('/pubbias-tests/index.html');
  await expect(page.locator('#body tr').first()).toBeVisible();
  const status = {};
  for (const p of PANELS) {
    await page.locator(`#${p}-run`).click();
    await expect(page.locator(`#${p}-csv`), p + ' calculated').toBeEnabled({ timeout: 20000 });
    status[p] = await page.locator(`#${p}-status`).textContent();
  }
  return status;
}

test('same studies: the other panels keep their results, and the identity check still passes', async ({ page }) => {
  const before = await runPanels(page), table = await page.locator('#body').innerHTML();
  await page.locator('#plus-run').click();
  await expect(page.locator('#plus-status')).toContainText('Leave-one-out complete');
  await expect(page.locator('#plus-identity')).toHaveAttribute('data-plus-identity', 'match');
  for (const p of PANELS) {
    await expect(page.locator(`#${p}-csv`), p).toBeEnabled();
    await expect(page.locator(`#${p}-status`), p).toHaveText(before[p]);
  }
  expect(await page.locator('#body').innerHTML()).toBe(table);
});

test('studies changed without an input event: the main table is refreshed and the other panels are emptied', async ({ page }) => {
  await runPanels(page);
  await page.locator('#plus-example').click();   // sets the format and the data from code
  await expect(page.locator('#plus-status')).toContainText('Leave-one-out complete: 13 omissions');
  await expect(page.locator('#plus-identity')).toHaveAttribute('data-plus-identity', 'match');
  expect(await page.evaluate(() => window._almLastPubbias().k)).toBe(13);
  for (const p of PANELS) await expect(page.locator(`#${p}-csv`), p).toBeDisabled();
});

test('studies typed but not run: the main table is refreshed for them', async ({ page }) => {
  await runPanels(page);
  await page.locator('#src').fill('0.05, 0.08\n-0.18, 0.10\n0.10, 0.15\n0.30, 0.09\n-0.12, 0.07\n0.05, 0.20');
  await page.locator('#plus-run').click();
  await expect(page.locator('#plus-identity')).toHaveAttribute('data-plus-identity', 'match');
  expect(await page.evaluate(() => window._almLastPubbias().k)).toBe(6);
  for (const p of PANELS) await expect(page.locator(`#${p}-status`), p).toHaveText(CLEARED);
});
