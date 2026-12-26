/**
 * Review pipeline (SENTENCES item 4): Citation chaser queries OpenAlex live, so the cited-by counts and the
 * works found change from day to day, but the page and its CSV carried no retrieval date, so a result could not
 * be reported or reproduced. The status line and the CSV must now state when the data was retrieved.
 */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('status line and CSV carry the OpenAlex retrieval time', async ({ page }) => {
  await page.route('https://api.openalex.org/**', (route) => {
    const u = route.request().url();
    const seed = { id: 'https://openalex.org/W1', title: 'Seed', publication_year: 2019, cited_by_count: 7, referenced_works: [], authorships: [] };
    route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(u.includes('filter=cites') ? { results: [{ ...seed, id: 'https://openalex.org/W2', title: 'Citer' }] } : seed) });
  });
  await page.goto(ALM_BASE_URL + '/citation-chaser/');
  await page.fill('#seeds', 'W1');
  await page.selectOption('#direction', 'both');
  await page.click('#btn-run');
  await expect(page.locator('#status')).toContainText(/Done\./, { timeout: 10000 });
  const status = await page.locator('#status').innerText();
  expect(status).toMatch(/retrieved \d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}.*UTC/i);
  expect(status).toMatch(/change|not reproducible|differ/i);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-export')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8').split('\n');
  expect(csv[0]).toContain('retrieved_utc');
  expect(csv[1]).toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
});

