/** citation-dedup: "Load demo" fills the box with made-up records and runs them (it used to run an empty box). */
import { test, expect } from '@playwright/test';

const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('Load demo shows a near-duplicate title and a shared DOI, whatever format was chosen', async ({ page }) => {
  await page.goto(BASE + '/citation-dedup/');
  await expect(page.locator('#input')).toHaveValue('');
  await page.selectOption('#format', 'titles');
  await page.click('#btn-demo');
  await expect(page.locator('#input')).toHaveValue(/randomised trial[\s\S]*randomized trial/);
  await expect(page.locator('#format')).toHaveValue('csv');
  const rows = (await page.inputValue('#input')).split('\n').slice(1).map(l => { const f = l.split(','); return { id: f[0], title: f[1], authors: f[2], year: f[3], journal: f[4], doi: f[5] }; });
  const got = await page.evaluate(r => window.__almDedup(r), rows);
  expect(got.clusters.map(c => c.slice().sort().join('+')).sort()).toEqual(['D001+D002', 'D003+D004', 'D005', 'D006']);
  for (const id of ['D001', 'D002', 'D003', 'D004']) await expect(page.locator('main')).toContainText(id);
});

test('Load demo asks before it replaces citations of the reader, and Cancel keeps everything', async ({ page }) => {
  const asked = []; let accept = false;
  page.on('dialog', d => { asked.push(d.message()); return accept ? d.accept() : d.dismiss(); });
  await page.goto(BASE + '/citation-dedup/');
  await page.click('#btn-demo');   // an empty box: no question
  await page.click('#btn-demo');   // the demo itself: no question
  expect(asked).toEqual([]);
  const own = 'My first own title\nMy second own title\nMy second own title';
  await page.selectOption('#format', 'titles');
  await page.fill('#input', own);
  await page.click('#btn-run');
  await expect(page.locator('main')).toContainText('My first own title');
  const before = await page.locator('main').innerText();
  await page.click('#btn-demo');
  expect(asked).toHaveLength(1); expect(asked[0]).toContain('Replace the citations');
  await expect(page.locator('#input')).toHaveValue(own);
  await expect(page.locator('#format')).toHaveValue('titles');
  expect(await page.locator('main').innerText()).toBe(before);
  accept = true;
  await page.click('#btn-demo');
  expect(asked).toHaveLength(2);
  await expect(page.locator('#input')).toHaveValue(/^id,title/);
  await expect(page.locator('main')).toContainText('D001');
});
