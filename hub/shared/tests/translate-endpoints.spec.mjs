// multivariate-ma: panel "If a treatment changes outcome 1 by x, what happens to outcome 2?"
import { test, expect } from './multivariate-ma-fixture.mjs';
import { readFileSync } from 'node:fs';
const ref = JSON.parse(readFileSync(new URL('../../../validation/translate-endpoints/reference.json', import.meta.url), 'utf8')).sets;
const last = page => page.evaluate(() => window._almLastMvTranslate());
test.beforeEach(async ({ page }) => {
  page.errors = []; page.on('pageerror', e => page.errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) page.errors.push(m.text()); });
  await page.goto('/multivariate-ma/index.html'); await page.waitForFunction(() => window._almLastMvTranslate && window._almLastMvTranslate());
});
test.afterEach(async ({ page }) => { expect(page.errors).toEqual([]); });

test('both published examples give the R numbers on screen', async ({ page }) => {
  await page.click('#tr-sens summary');
  for (const [btn, id, x, o2] of [['#btn-ex-berkey', 'berkey1998', '0.5', 'AL'], ['#btn-ex-hyp', 'hyp', '-12', 'DBP']]) {
    await page.click(btn); await page.fill('#tr-x', x);
    const q = await last(page), r = ref[id];
    expect(Math.abs(q.eta - r.eta)).toBeLessThan(1e-4); expect(Math.abs(q.mean - r.mean)).toBeLessThan(1e-4);
    for (const i of [0, 1]) { expect(Math.abs(q.ci[i] - r.deltaCI[i])).toBeLessThan(1e-3); expect(Math.abs(q.pi[i] - r.deltaPI[i])).toBeLessThan(1e-3); }
    await expect(page.locator('#tr-answer')).toContainText(`${o2} is expected to change by ${r.mean.toFixed(3)} (95% confidence interval ${r.deltaCI[0].toFixed(3)} to ${r.deltaCI[1].toFixed(3)})`);
    await expect(page.locator('#tr-answer')).toContainText(`between ${r.deltaPI[0].toFixed(3)} and ${r.deltaPI[1].toFixed(3)} (95% prediction interval)`);
    await expect(page.locator('#tr-body tr')).toHaveCount(5); await expect(page.locator('#tr-sens-body tr')).toHaveCount(4);
  }
});
test('the default x is the pooled mean until the reader types one', async ({ page }) => {
  await page.click('#btn-ex-hyp'); const mu = await page.evaluate(() => window._almLastMultivariate().mu[0]);
  expect(Math.abs(Number(await page.inputValue('#tr-x')) - mu)).toBeLessThan(0.1);
  await page.fill('#tr-x', '-25'); await expect(page.locator('#tr-warn')).toContainText('extrapolation');
  await page.click('#tr-reset'); await expect(page.locator('#tr-warn')).not.toContainText('extrapolation');
});
test('unusable input is refused and nothing stale stays on screen', async ({ page }) => {
  const empty = async re => { await expect(page.locator('#tr-answer')).toContainText(re); await expect(page.locator('#tr-body tr')).toHaveCount(0); await expect(page.locator('#tr-sens-body tr')).toHaveCount(0); expect(await last(page)).toBeNull(); };
  await page.click('#tr-sens summary'); await expect(page.locator('#tr-sens-body tr')).toHaveCount(4);
  await page.fill('#tr-x', 'abc'); await empty('Enter the change'); await expect(page.locator('#tr-x')).toHaveAttribute('aria-invalid', 'true');
  await page.fill('#tr-x', '0.4'); await expect(page.locator('#tr-body tr')).toHaveCount(5);
  await page.fill('#tr-level', '10'); await empty('The level must be'); await page.fill('#tr-level', '95');
  await page.fill('#f-data', 'a, 1, 1, 2, 1, 0.2\nb, 2, 1, 3, 1, 0.2\nc, 4, 1, 3, 1, 0.2'); await empty('At least 4');
  await page.fill('#f-data', 'a, 1, 1, 0, .1, 0\nb, 1.001, 1, 1, .1, 0\nc, 1, 1, 2, .1, 0\nd, 1.001, 1, 3, .1, 0\ne, 1, 1, 4, .1, 0'); await empty('do not differ');
  await page.fill('#f-data', 'a, 1, 1, 2, 1, 5\nb, 2, 1, 3, 1, 0.2\nc, 4, 1, 3, 1, 0.2\nd, 4, 1, 1, 1, 0'); await empty('No fitted model');
  await page.click('#btn-clear'); await empty('No fitted model');
});
test('outcome names are shown as text and the panel fits a phone', async ({ page }) => {
  await page.fill('#f-o1', '<img src=x onerror=window.__x=1>'); await expect(page.locator('#tr-answer')).toContainText('<img src=x'); await expect(page.locator('#alm-tr img')).toHaveCount(0);
  expect(await page.evaluate(() => window.__x)).toBeUndefined();
  await page.setViewportSize({ width: 390, height: 800 }); await page.click('#btn-ex-hyp');
  for (const s of await page.locator('#alm-tr summary').all()) await s.click();
  const over = await page.evaluate(() => { const p = document.getElementById('alm-tr').getBoundingClientRect(); return [p.right - innerWidth, ...[...document.querySelectorAll('#alm-tr p, #alm-tr input, #alm-tr button, #alm-tr div')].map(e => e.getBoundingClientRect().right - p.right)]; });
  expect(Math.max(...over)).toBeLessThanOrEqual(0.5);
  if (process.env.TR_SHOT) await page.locator('#alm-tr').screenshot({ path: process.env.TR_SHOT });
});
test('the panel answers quickly', async ({ page }) => {
  await page.click('#btn-ex-hyp'); const ms = await page.evaluate(() => { const t = performance.now(); window.AlmMvTranslateUI.render(); return performance.now() - t; }); expect(ms).toBeLessThan(1000);
});
