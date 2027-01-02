/** 1 Jan: no axis label may run outside its SVG (it is cut off on screen and in the exported picture). */
import { test, expect } from '@playwright/test';

async function clipped(page, url, prep, sel) {
  await page.goto(url);
  for (const s of prep) { const b = page.locator(s).first(); if (await b.count() && await b.isVisible()) { await b.click(); await page.waitForTimeout(500); } }
  await page.waitForTimeout(800);
  return page.evaluate((q) => {
    const s = document.querySelector(q), sb = s.getBoundingClientRect();
    return [...s.querySelectorAll('text')].filter((t) => t.textContent.trim()).filter((t) => {
      const b = t.getBoundingClientRect();
      return b.width && (b.left < sb.left - 1 || b.right > sb.right + 1 || b.top < sb.top - 1 || b.bottom > sb.bottom + 1);
    }).map((t) => t.textContent);
  }, sel);
}

test('cerqual: long finding names stay inside the heat map', async ({ page }) => {
  expect(await clipped(page, '/cerqual/index.html', ['#btn-demo'], 'svg#heat')).toEqual([]);
});

test('search-translator: the longest source name stays inside the bar chart', async ({ page }) => {
  expect(await clipped(page, '/search-translator/index.html', ['#btn-example', 'button:has-text("Load example")'], 'svg#plot')).toEqual([]);
});

test('benford-screen: the x-axis title is not cut off at the bottom', async ({ page }) => {
  expect(await clipped(page, '/benford-screen/index.html', ['#btn-example', 'button:has-text("Load example")'], 'svg:has(text)')).toEqual([]);
});
