/**
 * results-export: the Markdown download of a 500-study analysis must not pad every row to the longest cell.
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('influence 500-study .md export stays small (no huge trailing padding)', async ({ page }) => {
  await page.goto(BASE + '/influence/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(800);
  const rows = [];
  for (let i = 1; i <= 500; i++) rows.push(`${(-0.2 + ((i * 31) % 80 - 40) * 0.01).toFixed(4)}, ${(0.1 + (i % 12) * 0.015).toFixed(4)}, Study_${String(i).padStart(3, '0')}`);
  await page.evaluate((txt) => { document.getElementById('src').value = txt; document.getElementById('btn-run').click(); }, rows.join('\n'));
  await page.waitForTimeout(1000);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#alm-export-mount button[data-action="md"]')]);
  const text = fs.readFileSync(await dl.path(), 'utf8');
  const kRow = text.split('\n').find(l => l.startsWith('| k '));
  expect(kRow).toBeTruthy();
  expect(kRow.length).toBeLessThan(200);
  expect(text).not.toMatch(/ {200,}/);
  // the long per-study cell is still present in full
  expect(text).toContain('Study_500');
});
