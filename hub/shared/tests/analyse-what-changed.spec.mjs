// "What changed since an earlier version?" on Analyse my data.
import { test, expect } from '@playwright/test';
import { CASES } from '../../../validation/what-changed/cases.mjs';

const c = n => CASES.find(x => x.name === n);
async function load(page, text, measure) {
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/analyse-my-data/index.html');
  await page.locator('#data').fill(text); await page.locator('#go').click();
  if (measure) await page.locator('#mbin').selectOption(measure);
  await expect(page.locator('#wc')).toBeVisible();
  return errors;
}

test('the move is shared out between the studies, and the table total is the move itself', async ({ page }) => {
  const k = c('bcg-or'), errors = await load(page, k.now, 'OR');
  await page.locator('#wc-old').fill(k.old); await page.locator('#wc-go').click();
  const out = page.locator('#wc-out');
  await expect(out).toContainText('9 studies are unchanged; 3 added, 1 removed, 1 corrected.');
  await expect(out).toContainText('Aronson 1948 corrected (events_treatment 14 \u2192 4)');
  const f = await out.locator('tbody tr td:nth-child(2)').allTextContents(), x = f.map(s => Number(s.replace('\u00d7', '')));
  expect(x).toHaveLength(6);
  expect(Math.abs(x.slice(0, 5).reduce((a, b) => a * b, 1) - x[5])).toBeLessThan(0.004); // shown to 3 decimals
  expect(errors).toEqual([]);
});

test('a changed conclusion names the smallest set of changes, and the earlier version survives a re-run', async ({ page }) => {
  const k = c('continuous-md'); await load(page, k.now, 'MD');
  await page.locator('#wc-old').fill(k.old); await page.locator('#wc-go').click();
  await expect(page.locator('#wc-out')).toContainText('2 changes together are enough');
  await page.locator('#go').click();
  await expect(page.locator('#wc-out')).toBeEmpty();            // no stale comparison
  await expect(page.locator('#wc-old')).toHaveValue(k.old);
  await page.locator('#clear').click(); await page.locator('#data').fill(k.now); await page.locator('#go').click();
  await expect(page.locator('#wc-old')).toHaveValue('');
});

test('text pasted from elsewhere is shown as text, and mismatched data are refused in words', async ({ page }) => {
  await load(page, c('hr').now);
  await page.locator('#wc-old').fill('study,HR,lower,upper\n<img src=x onerror=window.bad=1>,0.8,0.6,1.1\nTrial 1,0.78,0.60,1.01\nTrial 2,0.85,0.70,1.03');
  await page.locator('#wc-go').click();
  await expect(page.locator('#wc-out')).toContainText('<img src=x'); expect(await page.evaluate(() => window.bad)).toBeUndefined();
  await page.locator('#wc-old').fill('study,r,n\nA,0.3,50\nB,0.4,60'); await page.locator('#wc-go').click();
  await expect(page.locator('#wc-out')).toContainText('different kinds of data');
});

test('no sideways scroll at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); const k = c('bcg-or'); await load(page, k.now, 'OR');
  await page.locator('#wc-old').fill(k.old); await page.locator('#wc-go').click(); await expect(page.locator('#wc-out table')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
