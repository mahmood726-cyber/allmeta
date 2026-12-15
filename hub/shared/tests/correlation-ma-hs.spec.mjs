// correlation-ma Hunter-Schmidt panel, end to end with real user events. Reference values are
// psychmeta 2.7.0 ma_r (individual correction for measurement error, package defaults) on the same
// five studies, run with unit/p17-hs-reference.R conventions; displayed to 3 decimals.
import { test, expect } from '@playwright/test';

const DATA = 'Ames 2011, 0.20, 60\nBose 2013, 0.35, 120\nCruz 2015, 0.15, 45\nDiaz 2018, 0.40, 200\nEkin 2020, 0.28, 90';
const REL = { 'Ames 2011': [0.80, 0.75], 'Bose 2013': [0.85, 0.80], 'Cruz 2015': [0.70, 0.88], 'Diaz 2018': [0.90, 0.70], 'Ekin 2020': [0.75, 0.82] };

async function open(page) {
  await page.goto('/correlation-ma/index.html');
  await page.waitForFunction(() => window._almCorrHS && window._almCorrHS());
  await page.locator('#f-data').fill(DATA);
  await expect(page.locator('#alm-hs-table tbody tr')).toHaveCount(1);
}
async function download(page, locator) {
  const [d] = await Promise.all([page.waitForEvent('download'), locator.click()]);
  const { readFileSync } = await import('node:fs');
  return { name: d.suggestedFilename(), text: readFileSync(await d.path(), 'utf8') };
}

test('bare-bones Hunter-Schmidt result matches psychmeta before any reliabilities', async ({ page }) => {
  await open(page);
  const bb = page.locator('#alm-hs-table tbody tr').first();
  await expect(bb).toContainText('0.324');
  await expect(bb).toContainText('[0.206, 0.441]');
  await expect(bb).toContainText('[0.274, 0.373]');
  await expect(bb).toContainText('88.4%');
  await expect(page.locator('#alm-hs-summary')).toContainText('Enter reliabilities');
});

test('list labels, type reliabilities: corrected rho matches psychmeta; R script reproduces it', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'List study labels' }).click();
  await expect(page.locator('#alm-hs-rel')).toHaveValue(/Ames 2011, , /);
  await page.locator('#alm-hs-rel').fill('# label, rxx, ryy\n' + Object.entries(REL).map(([l, [a, b]]) => `${l}, ${a}, ${b}`).join('\n'));
  const corrected = page.locator('#alm-hs-table tbody tr').nth(1);
  await expect(corrected).toContainText('0.407');
  await expect(corrected).toContainText('[0.265, 0.549]');
  await expect(corrected).toContainText('[0.369, 0.446]');
  await expect(page.locator('#alm-hs-summary')).toContainText('ρ̄ = 0.407');
  const r = await download(page, page.getByRole('button', { name: 'Download R script (psychmeta)' }));
  expect(r.name).toBe('correlation-ma-hunter-schmidt.R');
  expect(r.text).toContain('rxx = c(0.8, 0.85, 0.7, 0.9, 0.75)');
  expect(r.text).toContain('ma_method = "ic"');
  await expect(page.locator('#alm-hs-rmsg')).toContainText('individual correction');
});

test('same reliabilities for all studies; missing and bad lines are named, not guessed', async ({ page }) => {
  await open(page);
  await page.locator('#alm-hs-rxx').fill('0.8');
  await page.locator('#alm-hs-ryy').fill('0.9');
  await page.getByRole('button', { name: 'Apply to all studies' }).click();
  await expect(page.locator('#alm-hs-table tbody tr')).toHaveCount(2);
  await page.locator('#alm-hs-rel').fill('Ames 2011, 0.8, 0.9\nBose 2013, 1.4, 0.9\nNobody, 0.8, 0.8');
  const note = page.locator('#alm-hs-notice');
  await expect(note).toContainText('Reliability line 2');
  await expect(note).toContainText('matches no accepted study');
  await expect(note).toContainText('No reliabilities for 4 studies');
  await expect(page.locator('#alm-hs-table tbody tr')).toHaveCount(1);
});

test('exports carry the panel numbers; panel follows the data box', async ({ page }) => {
  await open(page);
  const j = JSON.parse((await download(page, page.locator('#alm-hs-export button[data-action=json]'))).text);
  expect(j.result.barebones.k).toBe(5);
  expect(j.result.barebones.mean_r).toBeCloseTo(0.3235872778791798, 12);
  const rep = (await download(page, page.locator('#alm-hs-export button[data-action=report-txt]'))).text;
  expect(rep).toContain('Hunter–Schmidt method as implemented in psychmeta');
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.locator('#alm-hs-out')).toContainText('Enter at least 2 studies');
  await page.getByRole('button', { name: 'Load example' }).click();
  await expect(page.locator('#alm-hs-table tbody tr th').first()).toContainText('Bare-bones');
});
