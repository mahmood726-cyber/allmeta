// correlation-ma moderator panel, end to end with real user events, on dat.molloy2014 (16 studies).
// Reference values: metafor 4.8-0 rma() via unit/p17-mod-reference.R (cases "dat.molloy2014 meanage"
// and "dat.molloy2014 controls", REML, Wald z), shown as the panel rounds them.
import { test, expect } from '@playwright/test';

const ROWS = [[0.187, 109, 22, 'none'], [0.162, 749, 53.59, 'none'], [0.34, 55, 43.36, 'none'], [0.32, 107, 41.7, 'none'], [0.27, 72, 46.39, 'none'], [0, 65, 41.2, 'none'], [0.175, 174, 52.3, 'none'], [0.05, 326, 41, 'multiple'], [0.26, 58, 77, 'none'], [0.01, 771, 78.6, 'multiple'], [-0.09, 56, 57.2, 'multiple'], [0.37, 91, 37.9, 'none'], [0, 116, 39.2, 'none'], [0.15, 537, 69, 'none'], [0.24, 158, 46.2, 'none'], [0.04, 65, 56, 'none']];
const DATA = ROWS.map(([r, n], i) => `row-${i + 1}, ${r}, ${n}`).join('\n');
const col = (j, name) => `# label, ${name}\n` + ROWS.map((x, i) => `row-${i + 1}, ${x[j]}`).join('\n');

async function open(page) {
  await page.goto('/correlation-ma/index.html');
  await page.waitForFunction(() => typeof window._almCorrMod === 'function');
  await page.locator('#f-data').fill(DATA);
  await expect(page.locator('#headline')).toContainText('k = 16');
}
async function download(page, locator) {
  const [d] = await Promise.all([page.waitForEvent('download'), locator.click()]);
  const { readFileSync } = await import('node:fs');
  return { name: d.suggestedFilename(), text: readFileSync(await d.path(), 'utf8') };
}

test('numeric moderator: meta-regression on mean age matches metafor', async ({ page }) => {
  await open(page);
  await page.locator('#alm-mod-vals').fill(col(2, 'meanage'));
  await expect(page.locator('#alm-mod-test')).toContainText('QM = 1.43 (df = 1), p = 0.232');
  await expect(page.locator('#alm-mod-test')).toContainText('R² = 11.8%');
  await expect(page.locator('#alm-mod-coef tbody tr').nth(1)).toContainText('-0.0024');
  await expect(page.locator('#alm-mod-coef caption')).toContainText('Meta-regression of Fisher z on meanage');
});

test('categorical moderator: subgroup test and per-subgroup pooled r match metafor', async ({ page }) => {
  await open(page);
  await page.locator('#alm-mod-fill').click();
  await expect(page.locator('#alm-mod-vals')).toHaveValue(/row-16, $/);
  await page.locator('#alm-mod-vals').fill(col(3, 'controls'));
  await expect(page.locator('#alm-mod-test')).toContainText('QM = 20.12 (df = 1), p < 0.001');
  const sub = page.locator('#alm-mod-sub tbody tr');
  await expect(sub).toHaveCount(2);
  await expect(sub.nth(0)).toContainText('0.017 [-0.041, 0.074]');
  await expect(sub.nth(1)).toContainText('0.177 [0.137, 0.216]');
  const r = await download(page, page.getByRole('button', { name: 'Download R script (metafor)' }));
  expect(r.text).toContain('factor(dat$g, levels = c("multiple", "none"))');
  expect(r.text).toContain('method = "REML", test = "z"');
});

test('panel follows the estimator and CI method; missing values are left out and named', async ({ page }) => {
  await open(page);
  const vals = col(3, 'controls').split('\n').slice(0, 15).join('\n'); // rows 15 and 16 have no value
  await page.locator('#alm-mod-vals').fill(vals);
  await expect(page.locator('#alm-mod-notice')).toContainText('2 studies have no moderator value');
  await page.locator('#f-method').selectOption('PM');
  await page.locator("input[name='alm-plus-test'][value='knha']").check();
  await expect(page.locator('#alm-mod-coef caption')).toContainText('PM, HKSJ, k = 14');
  await expect(page.locator('#alm-mod-test')).toContainText('F = ');
  await page.locator('#f-method').selectOption('FE');
  await expect(page.locator('#alm-mod-out')).toContainText('not applicable');
});

test('number codes as categories; exports carry the fit', async ({ page }) => {
  await open(page);
  await page.locator('#alm-mod-vals').fill('# label, setting\n' + ROWS.map((x, i) => `row-${i + 1}, ${i % 3 + 1}`).join('\n'));
  await expect(page.locator('#alm-mod-coef caption')).toContainText('Meta-regression');
  await page.locator('#alm-mod-cat').check();
  await expect(page.locator('#alm-mod-coef caption')).toContainText('as categories (reference: 1)');
  await expect(page.locator('#alm-mod-sub tbody tr')).toHaveCount(3);
  const j = JSON.parse((await download(page, page.locator('#alm-mod-export button[data-action=json]'))).text);
  expect(j.moderator).toBe('setting');
  expect(j.result.levels).toEqual(['1', '2', '3']);
});
