/**
 * A share link (the address after an analysis) opens the same analysis in a browser that has never seen the page.
 */
import { test, expect } from '@playwright/test';

const fill = async (page, id, value) => { await page.locator(id).fill(value); await page.locator(id).dispatchEvent('change'); };
const hashState = page => page.evaluate(() => { try { return JSON.parse(atob(location.hash.slice(1))); } catch { return {}; } });

async function openFresh(browser, url, before) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  if (before) await before(page);
  await page.goto('about:blank');
  await page.goto(url);
  return page;
}

test('cumulative-subgroup: the link opens the shared studies, view and title, not the example', async ({ page, browser }) => {
  const data = 'Alpha, 0.10, 0.10, 2011, G1\nBeta, 0.40, 0.15, 2012, G2\nGamma, 0.35, 0.12, 2013, G1';
  await page.goto('/cumulative-subgroup/');
  await fill(page, '#f-data', data);
  await page.locator('#f-view').selectOption('subgroup');
  await fill(page, '#f-title', 'Shared title');
  await expect.poll(async () => (await hashState(page)).title).toBe('Shared title');
  const other = await openFresh(browser, page.url());
  await expect(other.locator('#f-data')).toHaveValue(data);
  await expect(other.locator('#f-view')).toHaveValue('subgroup');
  await expect(other.locator('#f-title')).toHaveValue('Shared title');
  await expect(other.locator('#svg-host svg')).toContainText('Shared title');
  await other.context().close();
});

test('hsroc: the link opens the shared studies, also when the visitor has studies of their own saved', async ({ page, browser }) => {
  const data = 'S1, 80, 10, 20, 90\nS2, 70, 12, 25, 110\nS3, 60, 9, 11, 85\nS4, 95, 20, 14, 150\nS5, 44, 6, 16, 72';
  await page.goto('/hsroc/');
  await fill(page, '#f-data', data);
  await page.locator('#btn-run').click();
  await expect.poll(async () => (await hashState(page)).data).toBe(data);
  const url = page.url(), pooled = await page.locator('.stat .v').nth(1).textContent();
  for (const before of [null, async p => { await p.goto('/hsroc/'); await p.locator('#btn-run').click(); }]) {
    const other = await openFresh(browser, url, before);
    await expect(other.locator('#f-data')).toHaveValue(data);
    await expect(other.locator('.stat .v').nth(1)).toHaveText(pooled);
    await other.context().close();
  }
});

test('copas: the link carries the fit options, so it opens with the same numbers', async ({ page, browser }) => {
  await page.goto('/copas/');
  await expect(page.locator('#fit-status')).toContainText('Fitted in', { timeout: 20000 });
  expect(await hashState(page)).not.toHaveProperty('opts');            // defaults: the link is as it was
  await page.locator('#opt-tau').selectOption('DL');
  await page.locator('#opt-level').selectOption('0.9');
  await page.locator('#btn-run').click();
  await expect.poll(async () => (await hashState(page)).opts, { timeout: 20000 }).toEqual({ 'opt-tau': 'DL', 'opt-level': '0.9' });
  await expect(page.locator('main')).toContainText('90% CI');
  const other = await openFresh(browser, page.url());
  await expect(other.locator('#opt-tau')).toHaveValue('DL');
  await expect(other.locator('#opt-level')).toHaveValue('0.9');
  await expect(other.locator('#fit-status')).toContainText('Fitted in', { timeout: 20000 });
  await expect(other.locator('main')).toContainText('90% CI');
  await other.context().close();
});

test('hsroc: studies too many for a link are kept on reload, not replaced by the earlier linked studies', async ({ page }) => {
  await page.goto('/hsroc/');
  await fill(page, '#f-data', 'S1, 80, 10, 20, 90\nS2, 70, 12, 25, 110\nS3, 60, 9, 11, 85');
  await page.locator('#btn-run').click();
  await expect.poll(async () => (await hashState(page)).data).toContain('S3');
  const big = Array.from({ length: 120 }, (_, i) => `Study with a long label ${i}, ${40 + i % 30}, ${5 + i % 7}, ${8 + i % 9}, ${70 + i % 40}`).join('\n');
  await fill(page, '#f-data', big);
  await page.locator('#btn-run').click();
  await expect(page.locator('.stat .v').first()).toHaveText('120');
  await page.reload();
  await expect(page.locator('.stat .v').first()).toHaveText('120');
  await expect(page.locator('#f-data')).toHaveValue(big);
});
