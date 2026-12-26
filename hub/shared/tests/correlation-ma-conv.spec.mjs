// correlation-ma "Bring in studies" panel, end to end with real user events: a spreadsheet file chosen
// through the file input, and t / F / d statistics converted to r and added to the studies. Converted
// values are psychmeta 2.7.0 convert_es(output_es = "r") (unit/p17-conv-reference.R).
import { test, expect } from '@playwright/test';

const ROWS = [[0.187, 109], [0.162, 749], [0.34, 55], [0.32, 107], [0.27, 72], [0, 65], [0.175, 174], [0.05, 326], [0.26, 58], [0.01, 771], [-0.09, 56], [0.37, 91], [0, 116], [0.15, 537], [0.24, 158], [0.04, 65]];

async function open(page) {
  await page.goto('/correlation-ma/index.html');
  await page.waitForFunction(() => !!window.AlmCorrConvUI);
}
const file = (name, text) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text, 'utf8') });

test('semicolon file with decimal commas and a header in any order gives the dat.molloy2014 result', async ({ page }) => {
  await open(page);
  const csv = '﻿ni;Study;ri\r\n' + ROWS.map(([r, n], i) => `${n};"Molloy, row ${i + 1}";${String(r).replace('.', ',')}`).join('\r\n') + '\r\n';
  await page.locator('#alm-conv-file').setInputFiles(file('molloy.csv', csv));
  await expect(page.locator('#alm-conv-filemsg')).toContainText('Loaded 16 rows from molloy.csv');
  await expect(page.locator('#alm-conv-filemsg')).toContainText('semicolon separated, columns found by name');
  await expect(page.locator('#f-data')).toHaveValue(/Molloy, row 1, 0\.187, 109/);
  await expect(page.locator('#headline')).toContainText('k = 16');
  await expect(page.locator('#headline')).toContainText('0.149');
  await expect(page.locator('#res-body tr').first()).toContainText('Molloy, row 1');
});

test('rows the file cannot give are named and the rest load; an unreadable file leaves the data alone', async ({ page }) => {
  await open(page);
  const before = await page.locator('#f-data').inputValue();
  await page.locator('#alm-conv-file').setInputFiles(file('bad.csv', 'first,second,third\nA,0.2,50\n'));
  await expect(page.locator('#alm-conv-filemsg')).toContainText('Nothing loaded from bad.csv');
  await expect(page.locator('#f-data')).toHaveValue(before);
  await page.locator('#alm-conv-file').setInputFiles(file('mixed.tsv', 'A\t0.2\t50\nB\tn/a\t60\nC\t0.3\t70\nD\t0.1\t40\n'));
  await expect(page.locator('#alm-conv-filemsg')).toContainText('Loaded 3 rows from mixed.tsv');
  await expect(page.locator('#alm-conv-filemsg')).toContainText('Row 2');
  await expect(page.locator('#headline')).toContainText('k = 3');
});

test('t, F and d statistics convert as psychmeta does and are added to the studies', async ({ page }) => {
  await open(page);
  await page.locator('#f-data').fill('Kept, 0.2, 50');
  await page.locator('#alm-conv-stats').fill('Lab t, t, 2.5, 48\nLab F, F, -6.25, 48\nField d, d, 0.5, 30, 32\nOnly N, d, -0.3, 80\nBroken, t, 2.5');
  const rows = page.locator('#alm-conv-table tbody tr');
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(0)).toContainText('0.3394');   // psychmeta: 0.3394221, n = 50
  await expect(rows.nth(1)).toContainText('-0.3394');
  await expect(rows.nth(2)).toContainText('0.2424');   // 0.5 / sqrt(0.25 + 62^2 / (30 * 32)) = 0.242417, n = 62
  await expect(rows.nth(2)).toContainText('62');
  await expect(rows.nth(3)).toContainText('equal groups assumed');
  await expect(rows.nth(4)).toContainText('Not converted');
  await page.getByRole('button', { name: 'Add converted rows to the studies' }).click();
  await expect(page.locator('#alm-conv-msg')).toContainText('Added 4 rows to the studies; 1 line was not converted');
  await expect(page.locator('#headline')).toContainText('k = 5');
  const data = await page.locator('#f-data').inputValue();
  expect(data.split('\n')[0]).toBe('Kept, 0.2, 50');
  expect(data).toMatch(/Lab t, 0\.339422\d+, 50/);
  expect(data).toMatch(/Field d, 0\.24241\d+, 62/);
});
