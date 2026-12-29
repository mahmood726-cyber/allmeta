import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
// Adapted from PR #1501. Use the simulated multi-arm fixture, not an external dataset.
const rows = JSON.parse(readFileSync(new URL('./fixtures/ranking-networks.json', import.meta.url)))[1].rows;
const errors = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/nma/index.html');
  await page.fill('#f-data', rows.map(r => [r.study, r.t1, r.t2, r.est, r.se].join(',')).join('\n'));
  await page.click('#btn-run');
  await expect(page.locator('#league-host table')).toBeVisible();
});
test.afterEach(() => expect(errors).toEqual([]));

test('keyboard user gets every treatment, best first; the page results do not change; CSV and R code', async ({ page }) => {
  const before = await page.locator('#sucra-host').innerHTML();
  await expect(page.locator('#rk-csv')).toBeDisabled();
  await page.locator('#rk-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#rk-status')).toHaveText('6 trials (2 multi-arm), 4 treatments. A smaller effect is better.');
  await expect(page.locator('#rk-body tr')).toHaveCount(4);
  const want = await page.evaluate(() => {
    const v = (id) => document.getElementById(id).value, p = (x) => (100 * x).toFixed(1) + '%';
    return AlmNmaRanking.analyse(window.__almNmaCompute(v('f-data'), v('f-ref'), { tau: 'DL' }).rows, { ref: v('f-ref'), smaller: true }).treatments.sort((a, b) => b.sucra - a.sucra).map((t) => [t.treatment, p(t.best), p(t.plainBest), p(t.sucra), p(t.plainSucra)]);
  });
  const cells = await page.locator('#rk-body tr').evaluateAll((rs) => rs.map((r) => [...r.children].map((c) => c.textContent)));
  expect(cells).toEqual(want);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#rk-csv')]);
  expect(dl.suggestedFilename()).toBe('nma-ranking.csv');
  await expect(page.locator('#rk-r')).toContainText('rk <- t(apply(x, 1, rank))');
  expect(await page.locator('#sucra-host').innerHTML()).toBe(before);
});

test('the direction setting is used; changed inputs clear the table; too little data is refused with the reason', async ({ page }) => {
  await page.click('#rk-run'); await expect(page.locator('#rk-out')).toBeVisible();
  const first = await page.locator('#rk-body th').first().textContent();
  await page.selectOption('#f-dir', 'undesirable');
  await expect(page.locator('#rk-out')).toBeHidden(); await expect(page.locator('#rk-csv')).toBeDisabled();
  await page.click('#rk-run'); await expect(page.locator('#rk-status')).toContainText('A larger effect is better.');
  expect(await page.locator('#rk-body th').last().textContent()).toBe(first);
  await page.fill('#f-data', 's1, A, B, 0.5, 0.2\ns2, B, C, 0.3, 0.25');
  await page.click('#rk-run');
  await expect(page.locator('#rk-status')).toContainText('Not calculated: the network needs at least 2 degrees of freedom');
});

test('390 px: the panel stays inside the screen, and axe finds nothing in it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.click('#rk-run'); await expect(page.locator('#rk-out')).toBeVisible();
  await page.locator('#rk-out details summary').click();
  expect(await page.evaluate(() => document.getElementById('alm-ranking').getBoundingClientRect().right <= innerWidth + 1)).toBe(true);
  expect((await new AxeBuilder({ page }).include('#alm-ranking').analyze()).violations.map((v) => v.id)).toEqual([]);
});
