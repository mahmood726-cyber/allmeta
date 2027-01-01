/** courses: every "Pairs with" link goes to something that is there. */
import { test, expect } from '@playwright/test';

const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('every tool link on the courses page reaches a hub card or a page', async ({ page }) => {
  await page.goto(BASE + '/courses/');
  const links = await page.$$eval('a[href^="../"]', as => as.map(a => ({ name: a.textContent.trim(), url: a.href })));
  expect(links.length).toBeGreaterThan(20);
  await page.goto(BASE + '/');
  await page.waitForSelector('[id^="card-"]', { state: 'attached' }); // the tool groups start closed
  const missing = [];
  for (const { name, url } of links) {
    const u = new URL(url);
    if (u.hash.startsWith('#card-')) {
      if (!(await page.$('[id="' + u.hash.slice(1) + '"]'))) missing.push(name);
    } else if (!(await page.request.get(u.origin + u.pathname)).ok()) missing.push(name);
  }
  expect(missing).toEqual([]);
});
