/** prisma-screen: importing a JSON file keeps a record whose id starts with "#". */
import { test, expect } from '@playwright/test';

const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('a record with id "#12" is imported, not read as a comment line', async ({ page }) => {
  await page.goto(BASE + '/prisma-screen/');
  await page.setInputFiles('#file-import', {
    name: 'screen.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ records: [
      { id: '#12', title: 'Trial A', tag1: 'include', tag2: 'include', stage: 'full_text', reason: '' },
      { id: '13', title: 'Trial B', tag1: 'exclude', tag2: 'exclude', stage: 'title_abstract', reason: '' },
    ] })),
  });
  await expect(page.locator('#view-count')).toHaveText('2 of 2');
  await expect(page.locator('#records-table tbody tr td:first-child')).toHaveText(['#12', '13']);
});
