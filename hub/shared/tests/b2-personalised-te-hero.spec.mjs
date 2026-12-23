/**
 * personalised-te [B2]: loading the hero example ("Load a famous benchmark dataset") must refit.
 * Before the fix the hero loader wrote the 13-row SUBGROUP_DEMO into the textarea but the page did not refit
 * (no onAfterLoad, and the textarea has no input listener): the subgroup table kept the default example's
 * 3 subgroups and the export (window.__almLastPersonalised) kept its 10-row fit next to the new data.
 * Every other app with a hero loader refits on load (onAfterLoad: run).
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const URL = ALM_BASE_URL + '/personalised-te/index.html';

test('personalised-te: loading the hero example refits (table and export follow the loaded data)', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-alm-hero]');
  const before = await page.evaluate(() => window.__almLastPersonalised().fit.n_rows);
  expect(before, 'control: the default example is fitted on load').toBe(10);
  await page.selectOption('[data-alm-hero]', 'subgroup_demo');
  await expect.poll(() => page.evaluate(() => document.getElementById('src').value.trim().split('\n').length)).toBe(13);
  const st = await page.evaluate(() => {
    const acc = window.__almLastPersonalised();
    return {
      table: [...document.querySelectorAll('#subgroups tbody tr td:first-child')].map(t => t.textContent.trim()),
      n_rows: acc && acc.fit && acc.fit.n_rows, n_subgroups: acc && acc.fit && acc.fit.n_subgroups,
    };
  });
  expect(st.n_rows, 'export follows the loaded 13-row example, not the previous 10-row fit').toBe(13);
  expect(st.n_subgroups).toBe(4);
  expect(st.table.sort()).toEqual(['old/bm+', 'old/bm-', 'young/bm+', 'young/bm-']);
  expect(errors).toEqual([]);
});
