// correlation-ma dependent-correlations panel, end to end with real user events. Data: "synthetic
// correlations 11" of unit/p17-dep-reference.R (19 correlations from 8 studies); reference values are
// metafor 4.8-0 rma.mv(yi, vi, random = ~ 1 | study/es, method = "REML") and predict(), shown as the
// panel rounds them.
import { test, expect } from '@playwright/test';

const R = [0.14, -0.205, -0.188, 0.506, -0.04, 0.042, 0.297, 0.075, 0.464, 0.261, 0.532, 0.114, -0.069, 0.398, 0.67, 0.185, 0.181, 0.485, 0.325];
const N = [140, 112, 348, 58, 133, 230, 286, 158, 262, 360, 356, 237, 319, 117, 280, 217, 239, 69, 114];
const S = ['S1', 'S1', 'S1', 'S2', 'S3', 'S4', 'S4', 'S4', 'S4', 'S5', 'S5', 'S6', 'S6', 'S7', 'S7', 'S8', 'S8', 'S8', 'S8'];
const DATA = R.map((r, i) => `es-${i + 1}, ${r}, ${N[i]}`).join('\n');
const IDS = '# label, study\n' + S.map((s, i) => `es-${i + 1}, ${s}`).join('\n');

async function open(page, data = DATA) {
  await page.goto('/correlation-ma/index.html');
  await page.waitForFunction(() => typeof window._almCorrDep === 'function');
  await page.locator('#f-data').fill(data);
  await expect(page.locator('#headline')).toContainText('k = ' + data.split('\n').length);
}
async function download(page, locator) {
  const [d] = await Promise.all([page.waitForEvent('download'), locator.click()]);
  const { readFileSync } = await import('node:fs');
  return { name: d.suggestedFilename(), text: readFileSync(await d.path(), 'utf8') };
}

test('study list: three-level result matches metafor rma.mv', async ({ page }) => {
  await open(page);
  await page.locator('#alm-dep-fill').click();
  await expect(page.locator('#alm-dep-ids')).toHaveValue(/es-19, $/);
  await page.locator('#alm-dep-ids').fill(IDS);
  await expect(page.locator('#alm-dep-head')).toHaveText('k = 19 correlations from 8 studies · pooled r = 0.242 [0.067, 0.403] · 95% PI [-0.330, 0.684]');
  await expect(page.locator('#alm-dep-test-line')).toContainText('QE = 314.91 (df = 18), p < 0.001');
  const rows = page.locator('#alm-dep-table tbody tr');
  await expect(rows.nth(0)).toContainText('0.0465');
  await expect(rows.nth(0)).toContainText('53.6%');
  await expect(rows.nth(1)).toContainText('0.0355');
  await expect(rows.nth(1)).toContainText('40.8%');
  await expect(page.locator('#alm-dep-naive')).toContainText('r = 0.233 [0.111, 0.348], a confidence interval narrower');
});

test('repeated labels as studies; t intervals; R script and exports', async ({ page }) => {
  await open(page, R.map((r, i) => `${S[i]}, ${r}, ${N[i]}`).join('\n'));
  await page.locator('#alm-dep-same').check();
  await expect(page.locator('#alm-dep-idbox')).toBeHidden();
  await expect(page.locator('#alm-dep-head')).toContainText('pooled r = 0.242 [0.067, 0.403]');
  await page.locator('#alm-dep-test').selectOption('t');
  await expect(page.locator('#alm-dep-head')).toContainText('pooled r = 0.242 [0.054, 0.414]');
  await expect(page.locator('#alm-dep-test-line')).toContainText('(t(18))');
  const r = await download(page, page.getByRole('button', { name: 'Download R script (metafor rma.mv)' }));
  expect(r.name).toBe('correlation-ma-dependent.R');
  expect(r.text).toContain('random = ~ 1 | study/es, data = dat, method = "REML", test = "t"');
  expect(r.text).toContain('study = c("S1", "S1", "S1", "S2"');
  const json = await download(page, page.locator('#alm-dep-export button', { hasText: /JSON/ }).first());
  const obj = JSON.parse(json.text);
  expect(JSON.stringify(obj)).toContain('corr-ma-dependent-v1');
});

test('one correlation per study is refused with a reason; unknown and missing labels are named', async ({ page }) => {
  await open(page);
  await page.locator('#alm-dep-ids').fill('# label, study\n' + S.map((s, i) => `es-${i + 1}, X${i}`).join('\n'));
  await expect(page.locator('#alm-dep-out')).toContainText('no dependence to model');
  await page.locator('#alm-dep-ids').fill(IDS.split('\n').slice(0, 19).join('\n') + '\nnot-a-row, S9');
  await expect(page.locator('#alm-dep-notice')).toContainText('“not-a-row” matches no accepted correlation');
  await expect(page.locator('#alm-dep-notice')).toContainText('1 correlation has no study');
  await expect(page.locator('#alm-dep-head')).toContainText('k = 18 correlations from 8 studies');
});
