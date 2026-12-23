// A sequential-ma draft saved before the RIS field existed has no RIS. Restoring it used to keep the example's 4011.
// For the supplied rows, RIS 4011: final boundary 3.925348374, continue;
// RIS 1000: final boundary 1.979311343, reject-H0. Neither RIS was supplied by the old draft.
// The restore now clears the RIS so the page asks for one.
import { test, expect } from '@playwright/test';

const OLD_DRAFT = { version: 1, savedAt: new Date().toISOString(),
  values: { src: '0.25, 0.14, 500\n0.25, 0.10, 1000', 'f-alpha': '0.05', 'f-family': 'OBF' } };

test('restoring a draft with no RIS clears the RIS instead of keeping 4011', async ({ page }) => {
  await page.addInitScript(d => { try { localStorage.setItem('alm-autosave:sequential-ma', JSON.stringify(d)); } catch (_) {} }, OLD_DRAFT);
  await page.goto('/sequential-ma/index.html');
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.locator('#f-ris')).toHaveValue('');
  await expect(page.locator('#overall')).toContainText('required information size');
  await expect(page.locator('#looks tbody tr')).toHaveCount(0);
});

test('restoring a draft that has an RIS keeps it', async ({ page }) => {
  const d = { ...OLD_DRAFT, values: { ...OLD_DRAFT.values, 'f-ris': '1500' } };
  await page.addInitScript(x => { try { localStorage.setItem('alm-autosave:sequential-ma', JSON.stringify(x)); } catch (_) {} }, d);
  await page.goto('/sequential-ma/index.html');
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.locator('#f-ris')).toHaveValue('1500');
  await expect(page.locator('#looks tbody tr')).toHaveCount(2);
});
