/**
 * Plot export: when the page refuses (too few studies) the download buttons must not write a blank / placeholder file.
 * With enough studies the same download still works.
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

async function opened(page, path) {
  await page.goto(BASE + path, { waitUntil: 'load' });
  await page.waitForTimeout(800);
}
async function setData(page, sel, text, runSel) {
  await page.locator(sel).fill(text);
  if (runSel) await page.click(runSel);
  await page.waitForTimeout(800);
}
async function noDownload(page, click) {
  let got = false;
  page.on('download', () => { got = true; });
  await click();
  await page.waitForTimeout(2000);
  expect(got).toBe(false);
}
const three = '-0.2, 0.1, S1\n-0.1, 0.12, S2\n0.1, 0.15, S3';
const good = Array.from({ length: 8 }, (_, i) => `${(-0.4 + i * 0.07).toFixed(2)}, ${(0.1 + (i % 3) * 0.03).toFixed(2)}, S${i + 1}`).join('\n');

test('pubbias-tests k=3: no blank funnel download; k=8 downloads', async ({ page }) => {
  await opened(page, '/pubbias-tests/index.html');
  await setData(page, '#src', three, '#btn-run');
  await page.selectOption('#alm-plot-mount select[id$="-format"]', 'svg');
  await noDownload(page, () => page.click('#alm-plot-mount button:has-text("Download Funnel plot")'));
  await setData(page, '#src', good, '#btn-run');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#alm-plot-mount button:has-text("Download Funnel plot")')]);
  expect(dl.suggestedFilename()).toMatch(/\.svg$/);
});

test('influence k=2: no blank download', async ({ page }) => {
  await opened(page, '/influence/index.html');
  await setData(page, '#src', '-0.2, 0.1, S1\n-0.1, 0.12, S2', '#btn-run');
  await page.selectOption('#alm-plot-mount select[id$="-format"]', 'svg');
  await noDownload(page, () => page.click('#alm-plot-mount button:has-text("Download Leave-one-out forest")'));
  await setData(page, '#src', good, '#btn-run');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#alm-plot-mount button:has-text("Download Leave-one-out forest")')]);
  expect(dl.suggestedFilename()).toMatch(/\.svg$/);
});

test('meta-regression k=2: no placeholder-only SVG download', async ({ page }) => {
  await opened(page, '/meta-regression/index.html');
  await setData(page, '#f-data', 'S1, -0.3, 0.12, 10\nS2, -0.1, 0.15, 20');
  await page.selectOption('#alm-plot-mount select[id$="-format"]', 'svg');
  await noDownload(page, () => page.click('#alm-plot-mount button:has-text("Download Bubble plot")'));
});

test('cumulative-subgroup k=1: chart download refuses like the SVG button', async ({ page }) => {
  await opened(page, '/cumulative-subgroup/index.html');
  await setData(page, '#f-data', 'S1, -0.3, 0.12, 2020, A');
  await noDownload(page, () => page.click('#alm-chart-mount button[data-fmt="svg"]'));
});
