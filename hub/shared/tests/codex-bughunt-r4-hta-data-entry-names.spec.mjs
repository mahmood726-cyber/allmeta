import { test, expect } from '@playwright/test';

test('HTA: Enter Study Data grid controls have real accessible names', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hta-tutorial-completed', '1'));
  await page.goto('/HTA/');
  await page.waitForTimeout(1200);
  const r = await page.evaluate(() => [...document.querySelectorAll('#data-grid-body input, #data-grid-body button')].map(e => ({ k: e.dataset.col || 'remove', name: (e.getAttribute('aria-label') || '').trim() })));
  expect(r.length).toBeGreaterThan(0);
  expect(r.filter(x => !x.name)).toEqual([]);
  expect(r.filter(x => x.k === 'effect').every(x => /effect/i.test(x.name))).toBe(true);
  expect(r.filter(x => x.k === 'se').every(x => /standard error/i.test(x.name))).toBe(true);
  // a row added later is named too
  await page.evaluate(() => beginnerMode.addDataRow());
  const last = await page.evaluate(() => [...document.querySelectorAll('#data-grid-body tr:last-child input')].map(e => e.getAttribute('aria-label')));
  expect(last.every(Boolean)).toBe(true);
});
