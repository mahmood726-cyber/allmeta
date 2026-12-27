/** prisma-checklist: text in a loaded checklist file is shown as text, never parsed as HTML. */
import { test, expect } from '@playwright/test';

const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('a loaded location is text in the box: no script, no lost or decoded characters', async ({ page }) => {
  await page.goto(BASE + '/prisma-checklist/');
  const hostile = '</textarea><img src=x onerror="window.__pwned=1"> p. 4';
  const literal = 'Table 2: A &lt; B &amp; C';
  await page.setInputFiles('#file', {
    name: 'saved.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ '1': { status: 'yes', location: hostile }, '2': { status: 'yes', location: literal } })),
  });
  await expect(page.locator('#loc-1')).toHaveValue(hostile);
  await expect(page.locator('#loc-2')).toHaveValue(literal);
  await expect(page.locator('#list img')).toHaveCount(0);
  expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
});
