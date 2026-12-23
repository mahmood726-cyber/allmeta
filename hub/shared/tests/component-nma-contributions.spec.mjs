// component-nma: "Where does each component effect come from?" panel in the browser.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const root = new URL('../../../', import.meta.url), app = '/component-nma/index.html';
const ref = JSON.parse(readFileSync(new URL('component-nma/validate/contributions-reference.json', root), 'utf8'));
const pct = (t) => Number(t.replace('%', ''));

test('the built-in example: rows, totals, and both downloads', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(app);
  await expect(page.locator('#ccb-status')).toHaveText('Not calculated.');
  await expect(page.locator('#ccb-out')).toBeHidden();
  await page.click('#ccb-run');
  await expect(page.locator('#ccb-out')).toBeVisible();
  for (const id of ['#ccb-edges', '#ccb-studies']) {
    const t = await page.locator(`${id} tr td:nth-child(2)`).allTextContents();
    expect(t.length).toBeGreaterThan(1);
    expect(Math.abs(t.reduce((a, x) => a + pct(x), 0) - 100)).toBeLessThan(0.051 * t.length);
  }
  let [d] = await Promise.all([page.waitForEvent('download'), page.click('#ccb-csv')]);
  expect(d.suggestedFilename()).toBe('cnma-contributions.csv');
  [d] = await Promise.all([page.waitForEvent('download'), page.click('#ccb-r')]);
  expect(d.suggestedFilename()).toBe('cnma-contributions.R');
  const code = readFileSync(await d.path(), 'utf8');
  expect(code).toContain('cnma_contributions(fit,');
  expect(errors).toEqual([]);
});

test('Linde2016: the page shows what the exported R script gives', async ({ page }) => {
  await page.goto(app);
  await page.fill('#cma-src', ref.linde.text);
  await page.fill('#cma-inactive', 'placebo');
  await page.selectOption('#model', 'random');
  await page.selectOption('#ccb-comp', 'ind drug');
  await page.click('#ccb-run');
  await expect(page.locator('#ccb-out')).toBeVisible();
  const R = ref.linde.exported.find((x) => x.component.toLowerCase() === 'ind drug');
  const shown = (await page.locator('#ccb-edges tr td:nth-child(2)').allTextContents()).map(pct);
  const want = [...R.contribution].sort((a, b) => b - a);
  expect(shown.length).toBe(want.length);
  shown.forEach((x, i) => expect(Math.abs(x - 100 * want[i])).toBeLessThan(0.0501));
  await expect(page.locator('#ccb-summary')).toContainText('runs through paths of more than four comparisons');
});

test('editing the data clears the result; bad input is explained; phone width does not overflow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(app);
  await page.click('#ccb-run');
  await expect(page.locator('#ccb-out')).toBeVisible();
  const w = await page.evaluate(() => { const r = document.getElementById('ccb-panel').getBoundingClientRect(); return { right: r.right, vw: document.documentElement.clientWidth }; });
  expect(w.right).toBeLessThanOrEqual(w.vw + 1);
  await page.fill('#cma-src', 'nothing');
  await expect(page.locator('#ccb-out')).toBeHidden();
  await expect(page.locator('#ccb-csv')).toBeDisabled();
  await page.click('#ccb-run');
  await expect(page.locator('#ccb-status')).toContainText('Not calculated:');
});
