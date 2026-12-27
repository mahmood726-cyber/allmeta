// rare-events-glmm: the panel with profile-likelihood intervals and Bartlett correction, driven by real clicks and typing.
// Reference limits: printed by the panel's own downloadable base-R script (rare-events-glmm/tests/fixtures/profile-bartlett-r.json).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const REF = JSON.parse(readFileSync(new URL('../../../rare-events-glmm/tests/fixtures/profile-bartlett-r.json', import.meta.url), 'utf8')).sets;
const text = d => d.ai.map((a, i) => ['S' + (i + 1), a, d.n1[i], d.ci[i], d.n2[i]].join(', ')).join('\n');
const BENIGN = /frame-ancestors'? is ignored when delivered via (a <meta>|an HTML meta)/;
test.describe.configure({ timeout: 180_000 });

let errors;
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  await page.goto('/rare-events-glmm/index.html');
  await expect(page.locator('#summary .card').first()).toBeVisible();
});
test.afterEach(() => { expect(errors).toEqual([]); });
const open = page => page.locator('#plsbc-panel summary').click();
const cell = (page, kind) => page.locator(`#plsbc-out tr[data-kind="${kind}"] td`).nth(1);

test('limits match R, and the main results do not change', async ({ page }) => {
  const before = await page.locator('#summary').innerText();
  await open(page);
  await page.locator('#plsbc-run').click();
  for (const kind of ['none', 'published', 'corrected']) {
    await expect(cell(page, kind)).toBeVisible({ timeout: 60_000 });
    const got = (await cell(page, kind).innerText()).split(' to ').map(Number);
    REF.page.r[kind].forEach((x, i) => expect(Math.abs(got[i] - x)).toBeLessThan(2e-4));
  }
  expect(await page.locator('#summary').innerText()).toBe(before);
});
test('complete separation: one infinite limit, explained', async ({ page }) => {
  await open(page);
  await page.locator('#src').fill(text(REF.sep));
  await page.locator('#plsbc-run').click();
  await expect(cell(page, 'published')).toHaveText('−∞ to -2.0167', { timeout: 60_000 });
  await expect(page.locator('#plsbc-out')).toContainText('Complete separation');
});
test('changed inputs clear the result; bad inputs are refused', async ({ page }) => {
  await open(page);
  await page.locator('#plsbc-run').click();
  await expect(cell(page, 'none')).toBeVisible({ timeout: 60_000 });
  await page.locator('#plsbc-level').fill('90');
  await expect(page.locator('#plsbc-out table')).toHaveCount(0);
  for (const v of ['0.95', '100', '', 'abc']) {
    await page.locator('#plsbc-level').fill(v); await page.locator('#plsbc-run').click();
    await expect(page.locator('#plsbc-error')).toContainText('Confidence level');
  }
  await page.locator('#plsbc-level').fill('95');
  await page.locator('#src').fill('A, 5, 10, 11, 10\nB, 1, 10, 2, 10');
  await page.locator('#plsbc-run').click();
  await expect(page.locator('#plsbc-error')).toContainText('Line 1');
  await expect(page.locator('#plsbc-r')).toHaveCount(0);
});
test('the R script carries the data, the level and the page limits', async ({ page }) => {
  await open(page);
  await page.locator('#plsbc-run').click();
  await expect(page.locator('#plsbc-r')).toBeVisible({ timeout: 60_000 });
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#plsbc-r').click()]);
  const s = readFileSync(await d.path(), 'utf8');
  expect(d.suggestedFilename()).toBe('rare-events-bartlett-profile.R');
  expect(s).toContain('ai <- c(' + REF.page.ai.join(', ') + ')');
  expect(s).toContain('level <- 0.95');
  expect(s).not.toMatch(/undefined|NaN|null|Infinity/);
});
