import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const COLS = [{ name: 'study', type: 'string' }, { name: 'yi', type: 'float' }, { name: 'sei', type: 'float' }];

test.describe('csv-upload names the real reason for an unreadable file', () => {
  async function parse(page, text) {
    await page.goto(BASE + '/copas/');
    return page.evaluate(([t, c]) => window.alm.csvUpload.parse(t, c), [text, COLS]);
  }
  test('semicolon-separated file says semicolons', async ({ page }) => {
    const r = await parse(page, 'study;yi;sei\nA;0.1;0.2\nB;0.2;0.3\n');
    expect(r.rows).toEqual([]);
    expect(r.warnings.join(' ')).toMatch(/semicolons/);
  });
  test('tab-separated file says tabs', async ({ page }) => {
    const r = await parse(page, 'study\tyi\tsei\nA\t0.1\t0.2\n');
    expect(r.rows).toEqual([]);
    expect(r.warnings.join(' ')).toMatch(/tabs/);
  });
  test('binary file says it is not a text CSV', async ({ page }) => {
    const r = await parse(page, '\u0089PNG\r\n\u001a\n\u0000\u0000\u0000\rIHDR');
    expect(r.rows).toEqual([]);
    expect(r.warnings.join(' ')).toMatch(/not a text CSV/);
  });
  test('a plain comma CSV and a quoted comma still parse', async ({ page }) => {
    const r = await parse(page, 'study,yi,sei\n"A, 1",0.1,0.2\nB,0.2,0.3\n');
    expect(r.rows.length).toBe(2);
    expect(r.rows[0].study).toBe('A, 1');
  });
});
