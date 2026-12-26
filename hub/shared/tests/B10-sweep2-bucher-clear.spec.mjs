// B10 sweep 2 (25 Dec 2026): "Clear all" on the Bucher page emptied only the treatment names. The effects, the SEs and the
// pasted CSV stayed, and the result said "Import rejected: saved inputs lack treatment names" as if an old link had been opened.
import { test, expect } from '@playwright/test';
const CSV = 'treat1,treat2,TE,seTE\nmetf,plac,-1.9,0.1414\nmetf,plac,-0.82,0.0992\nrosi,plac,-1.34,0.1435\nrosi,plac,-1.1,0.1141';
async function clearAll(page) {
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.locator('dialog[data-role="confirm-clear"] button[value="confirm"]').click();
}
test('Bucher Clear all empties the form, the pasted CSV and the result, and Undo brings them back', async ({ page }) => {
  await page.goto(new URL('/bucher/', test.info().project.use.baseURL).href);
  await page.waitForFunction(() => !!window._almLastBucher);
  await page.locator('#scale').selectOption('raw');
  for (const [id, v] of [['A', 'metf'], ['B', 'rosi'], ['C', 'plac']]) await page.locator('#treat' + id).fill(v);
  await page.locator('#alm-csv-mount textarea').fill(CSV);
  await page.locator('#alm-csv-mount [data-action="parse-paste"]').click();
  await expect(page.locator('#import-status')).toContainText('Imported');
  await clearAll(page);
  await expect(page.locator('#import-status')).toHaveText('Cleared.');
  for (const id of ['dAC', 'seAC', 'dBC', 'seBC', 'treatA', 'treatB', 'treatC']) await expect(page.locator('#' + id)).toHaveValue('');
  await expect(page.locator('#alm-csv-mount textarea')).toHaveValue('');
  await expect(page.locator('#body')).toContainText('Cleared');
  await expect(page.locator('#body')).not.toContainText('Import rejected');
  await expect(page.locator('#plot')).toBeEmpty();
  expect(await page.evaluate(() => window._almLastBucher())).toBeNull();
  expect(new URL(page.url()).hash).toBe('');   // the cleared numbers are not left in the address
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#treatA')).toHaveValue('metf');
  await expect(page.locator('#dAC')).not.toHaveValue('');
});
