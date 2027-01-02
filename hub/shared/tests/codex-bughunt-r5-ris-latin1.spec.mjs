import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const ris = 'TY  - JOUR\nTI  - Caf\u00e9 study of M\u00fcller\nAU  - Mu\u00f1oz, J\nPY  - 2020\nER  - \n';
for (const pg of ['extract', 'screen']) {
  test(`${pg}: a Latin-1 RIS file keeps its accents`, async ({ page }) => {
    await page.goto(`${BASE}/${pg}/`);
    await page.locator('#file-import').setInputFiles({ name: 'latin1.ris', mimeType: 'text/plain', buffer: Buffer.from(ris, 'latin1') });
    await page.waitForTimeout(900);
    const text = await page.evaluate(() => document.body.innerText + ' ' + [...document.querySelectorAll('input,textarea')].map(e => e.value).join(' '));
    expect(text).toContain('Café study');
    expect(text).not.toContain('\ufffd');
  });
}
