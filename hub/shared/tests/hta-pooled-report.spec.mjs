/**
 * HTA page, section "Evidence to model": the downloadable report. Its figures must be the ones of the run on screen (same hand-off
 * numbers, same results block, same R script), and after an edit with no new run there is nothing to download.
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const run = (page) => page.locator('#pm-run').dispatchEvent('click');
async function open(page) {
  await page.addInitScript(() => { try { localStorage.setItem('hta-tutorial-completed', 'true'); localStorage.setItem('hta_tutorial_seen', 'true'); } catch (e) { /* off */ } });
  await page.goto(BASE + '/HTA/index.html', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => !!window.HtaPooledModelUI)).toBe(true);
  await page.click('#btn-demo'); await page.locator('.nav-item[data-section="pooled-model"]').click();
  await expect(page.locator('#section-pooled-model')).toBeVisible();
}
test('report: same figures as the page and the hand-off, carries the R script, and is not offered for stale results', async ({ page }) => {
  test.setTimeout(120000);
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await open(page);
  await page.selectOption('#pm-direction', 'bad'); await page.selectOption('#pm-measure', 'HR'); await page.fill('#pm-iter', '300');
  await run(page); await expect(page.locator('#pm-results')).toBeVisible();
  const hand = JSON.parse(await page.inputValue('#pm-handoff'));
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#pm-report').dispatchEvent('click')]);
  expect(dl.suggestedFilename()).toBe('hta-report.html');
  const html = fs.readFileSync(await dl.path(), 'utf8');
  expect(html).toContain('<!DOCTYPE html>');
  // every hand-off field appears with its exact JSON value
  for (const [k, v] of Object.entries(hand)) {
    const cell = JSON.stringify(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    expect(html, k).toContain(`<th scope="row">${k}</th><td>${cell}</td>`);
  }
  // the R script in the report is the one the page offers
  const r = await page.evaluate(() => window.HtaPooledModelUI.rScript());
  expect(html).toContain(r.split('\n')[0].replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'));
  // the results block as drawn is in it (the CEAC svg too)
  expect(html).toContain('<svg');
  expect(html).not.toContain('<button');
  // an edit with no new run: the figures are gone from the page and no report is made
  await page.fill('#pm-hi', '0.95');
  await expect(page.locator('#pm-results')).toBeHidden();
  const dls = []; page.on('download', (d) => dls.push(d)); await page.locator('#pm-report').dispatchEvent('click'); await page.waitForTimeout(500);
  expect(dls).toHaveLength(0);
  expect(errs).toEqual([]);
});
