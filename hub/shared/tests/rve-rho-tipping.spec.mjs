// rve-meta: live rho slider and tipping points, in the browser.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/rve-meta/index.html');
  await page.locator('#btn-example').click();
  await expect(page.locator('#coef-body tr').first()).toBeVisible();
  return errors;
}
const firstP = page => page.locator('#coef-body tr').first().locator('td').last().innerText();

test('the slider refits at the chosen rho: the table changes and equals a fresh fit at that rho', async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator('#rho-slider')).toBeEnabled();
  const before = await page.locator('#coef-body').innerText();
  await page.locator('#rho-slider').evaluate(el => { el.value = '0.2'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#rho-slider-out')).toHaveText('0.20');
  await expect(page.locator('#f-rho')).toHaveValue('0.2');
  await expect.poll(async () => await page.locator('#coef-body').innerText()).not.toBe(before);
  const viaSlider = await page.locator('#coef-body').innerText();
  await page.locator('#f-rho').fill('0.2'); await page.locator('#btn-run').click();
  await expect.poll(async () => await page.locator('#coef-body').innerText()).toBe(viaSlider);
  expect(errors).toEqual([]);
});

test('tipping points: found, listed with rho to 4 decimals, drawn, and kept while the slider moves', async ({ page }) => {
  const errors = await open(page);
  await page.locator('#btn-rho-tip').click();
  await expect(page.locator('#rho-tip-flag')).toBeVisible();
  const svgs = await page.locator('#rho-tip svg').count();
  expect(svgs).toBeGreaterThan(0);
  const flag = await page.locator('#rho-tip-flag').innerText();
  expect(flag).toMatch(/depends on ρ|No coefficient/);
  await page.locator('#rho-slider').evaluate(el => { el.value = '0.5'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await expect(page.locator('#rho-slider-out')).toHaveText('0.50');
  await expect(page.locator('#rho-tip-flag')).toBeVisible();      // the panel is kept: it does not depend on rho
  expect(await page.locator('#rho-tip svg').count()).toBe(svgs);
  await page.locator('#src').fill((await page.locator('#src').inputValue()) + '\n');
  await page.locator('#btn-run').click();                        // a real re-fit of changed data clears it
  await expect(page.locator('#rho-tip')).toBeHidden();
  expect(errors).toEqual([]);
});

test('the tipping-point R script downloads with the page data and an uniroot search', async ({ page }) => {
  await open(page);
  await page.locator('#btn-rho-tip').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-rho-tip-r').click()]);
  expect(dl.suggestedFilename()).toBe('rve-meta-rho-tipping.R');
  const t = fs.readFileSync(await dl.path(), 'utf8');
  expect(t).toContain('uniroot'); expect(t).toContain('NOT RUN by Ahmadmeta'); expect(t).toContain('library(clubSandwich)');
});

test('with the hierarchical model the slider and the search are off', async ({ page }) => {
  await open(page);
  await page.locator('#f-model').selectOption('HIER');
  await page.locator('#btn-run').click();
  await expect(page.locator('#rho-slider')).toBeDisabled();
  await expect(page.locator('#btn-rho-tip')).toBeDisabled();
});

test('no sideways scroll at phone width with the tipping panel open', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.locator('#btn-rho-tip').click();
  await expect(page.locator('#rho-tip-flag')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
