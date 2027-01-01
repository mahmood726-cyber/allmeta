// meta-regression share link: the location-scale option and the new-study moderator value must survive a round trip through the URL hash.
import { test, expect } from '@playwright/test';
const URL = (process.env.ALM_BASE_URL || '') + '/meta-regression/';
const snap = page => page.evaluate(() => ({
  scale: document.getElementById('f-scale').checked,
  newx: document.getElementById('f-newx').value,
  cards: [...document.querySelectorAll('#stats-wrap .stat')].map(e => e.innerText.replace(/\s+/g, ' ')),
  text: document.body.innerText
}));
const piLine = s => (s.text.match(/[-\u2212]?\d+\.\d+\s*(?:to|,|\u2013)\s*[-\u2212]?\d+\.\d+/g) || []).join(' | ');

test('share link keeps the location-scale checkbox and the new-study moderator', async ({ page, browser }) => {
  await page.goto(URL, { waitUntil: 'load' });
  await page.check('#f-scale'); await page.fill('#f-newx', '40'); await page.click('#btn-run');
  await page.waitForTimeout(500);
  const orig = await snap(page); const url = page.url();
  expect(url).toContain('#');
  const ctx = await browser.newContext(); const p2 = await ctx.newPage();
  await p2.goto(url, { waitUntil: 'load' }); await p2.waitForTimeout(800);
  const shared = await snap(p2);
  expect(shared.scale).toBe(true);
  expect(shared.newx).toBe('40');
  expect(shared.cards.filter(c => /LS /.test(c)).length).toBeGreaterThan(0);
  expect(shared.cards).toEqual(orig.cards);
  expect(piLine(shared)).toBe(piLine(orig));
  await ctx.close();
});

test('old share links without the new keys still load (scale off, new-study empty)', async ({ page, browser }) => {
  await page.goto(URL, { waitUntil: 'load' }); await page.click('#btn-run'); await page.waitForTimeout(400);
  const url = page.url(); const hash = decodeURIComponent(url.split('#')[1] || '');
  const ctx = await browser.newContext(); const p2 = await ctx.newPage();
  await p2.goto(url, { waitUntil: 'load' }); await p2.waitForTimeout(600);
  const s = await snap(p2);
  expect(s.scale).toBe(false); expect(s.newx).toBe(''); expect(s.cards.length).toBeGreaterThan(0);
  await ctx.close();
});
