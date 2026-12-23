// rare-events-glmm: the leave-one-out panel, driven by real clicks. R values: validation/glmm-leave-one-out/results (metafor refits; for
// CM.EL, where rma.glmm fails on most of them, the base-R integration in diagnose.txt).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const HINE = 'Chopra, 2, 39, 1, 43\nMogensen, 4, 44, 4, 44\nPitt, 6, 107, 4, 110\nDarby, 7, 103, 5, 100\nBennett, 7, 110, 3, 106\nOBrien, 11, 154, 4, 146';
const ref = m => m === 'CM.EL' ? [...readFileSync(new URL('../../../validation/glmm-leave-one-out/results/diagnose.txt', import.meta.url), 'utf8').matchAll(/^without [1-6] +theta (\S+) se/gm)].map(x => Math.exp(Number(x[1])))
  : readFileSync(new URL('../../../validation/glmm-leave-one-out/results/r-fits.csv', import.meta.url), 'utf8').split(/\r?\n/)
  .map(l => l.split(',')).filter(r => r[0] === 'hine1989' && r[1] === m && r[2] !== '0').map(r => Math.exp(Number(r[3])));
const BENIGN = /frame-ancestors'? is ignored when delivered via (a <meta>|an HTML meta)/;
test.describe.configure({ timeout: 180_000 });
let errors;
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  await page.goto('/rare-events-glmm/index.html');
  await expect(page.locator('#summary .card').first()).toBeVisible();
  await page.locator('#loo-panel summary').click();
});
test.afterEach(() => { expect(errors).toEqual([]); });

for (const m of ['UM.FS', 'CM.EL']) test(`${m}: every row equals the R refit, and the main result does not change`, async ({ page }) => {
  await page.locator('#f-model').selectOption(m); await page.locator('#src').fill(HINE); await page.locator('#btn-run').click();
  await expect(page.locator('#summary .card').first()).toBeVisible();
  const before = await page.locator('#summary').innerText();
  await page.locator('#loo-run').click();
  await expect(page.locator('#loo-out tbody tr')).toHaveCount(6, { timeout: 60_000 });
  const got = await page.locator('#loo-out tbody tr td:nth-child(2)').allInnerTexts(), want = ref(m);
  expect(want).toHaveLength(6); got.forEach((v, i) => expect(Math.abs(Number(v) - want[i])).toBeLessThan(3e-3));
  await expect(page.locator('#loo-verdict')).toContainText('OBrien');
  expect(await page.locator('#summary').innerText()).toBe(before);
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#loo-r').click()]), s = readFileSync(await d.path(), 'utf8');
  expect(s).toContain(m === 'CM.EL' ? 'integrate(' : 'model = "UM.FS"'); expect(s).toContain('"OBrien"'); expect(s).not.toMatch(/undefined|NaN/);
});
test('edits clear the table; UM.RS and bad rows are refused', async ({ page }) => {
  await page.locator('#loo-run').click(); await expect(page.locator('#loo-out tbody tr')).toHaveCount(8, { timeout: 60_000 });
  await page.locator('#src').fill('A, 1, 10, 2, 10'); await expect(page.locator('#loo-out table')).toHaveCount(0);
  await page.locator('#loo-run').click(); await expect(page.locator('#loo-error')).toContainText('At least 3 studies');
  await page.locator('#src').fill('A, 11, 10, 2, 10'); await page.locator('#loo-run').click(); await expect(page.locator('#loo-error')).toContainText('Line 1');
  await page.locator('#src').fill(HINE); await page.locator('#f-model').selectOption('UM.RS'); await page.locator('#loo-run').click();
  await expect(page.locator('#loo-error')).toContainText('offered for');
});
