/** A p-value is never exactly 0: small ones are shown as "< 0.001", not "0.000". */
import { test, expect } from '@playwright/test';

const put = async (page, id, value) => { await page.locator(id).fill(value); await page.locator(id).dispatchEvent('change'); };
const none = async loc => expect(await loc.innerText()).not.toMatch(/(^|[^\d.])0\.000(?!\d)/);

test('mh-peto main table', async ({ page }) => {
  await page.goto('/mh-peto/');
  await put(page, '#src', 'A, 50, 60, 5, 60\nB, 40, 52, 5, 52\nC, 70, 80, 4, 79');
  await page.locator('#btn-run').click();
  await expect(page.locator('#pooled-body tr').first().locator('td').last()).toHaveText('<0.001');
  await expect(page.locator('#pooled-body tr').nth(1).locator('td').last()).toHaveText('<0.001');
});

test('cumulative-subgroup: test between subgroups, card and plot', async ({ page }) => {
  await page.goto('/cumulative-subgroup/');
  await put(page, '#f-data', 'A, -1.5, 0.1, 2001, G1\nB, -1.4, 0.1, 2002, G1\nC, 0.5, 0.1, 2003, G2\nD, 0.6, 0.1, 2004, G2');
  await page.locator('#f-view').selectOption('subgroup');
  await expect(page.locator('#svg-host svg')).toContainText('p < 0.001');
  await expect(page.locator('.stat .v', { hasText: 'p<0.001' })).toHaveCount(1);
});

test('p-curve tests table', async ({ page }) => {
  await page.goto('/p-curve/');
  await put(page, '#src', Array(12).fill('0.0005').join('\n'));
  await page.locator('#btn-run').click();
  await expect(page.locator('[data-q="fisher_p"]')).toHaveText('< 0.001');
  await none(page.locator('#tests-body'));
});

test('pubbias-tests main table, and the check of that table in the leave-one-out panel', async ({ page }) => {
  await page.goto('/pubbias-tests/');
  // standard normal deviate = 1 + 4 precision-free: a strong small-study pattern, Egger p far below 0.001
  const se = [0.05, 0.08, 0.1, 0.13, 0.16, 0.2, 0.25, 0.3, 0.35, 0.4], e = [0.03, -0.04, 0.02, 0.05, -0.03, 0.04, -0.05, 0.02, -0.02, 0.03];
  await put(page, '#src', se.map((s, i) => `${(0.1 + 3 * s + e[i] * s).toFixed(4)}, ${s}`).join('\n'));
  await page.locator('#btn-run').click();
  await expect(page.locator('#body tr').first().locator('td').nth(2)).toHaveText('< 0.001');
  await none(page.locator('#body tr').first());
  await page.locator('#plus-run').click();
  await expect(page.locator('[data-plus-identity]').first()).toHaveAttribute('data-plus-identity', 'match');
});
