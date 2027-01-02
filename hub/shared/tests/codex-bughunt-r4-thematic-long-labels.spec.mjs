/** thematic-synthesis: a long theme or code name stays inside its box in the map (and in the exported image). */
import { test, expect } from '@playwright/test';

const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const URL_ = BASE + '/thematic-synthesis/';

test('long theme and code names are cut to their boxes, with the full name on hover', async ({ page }) => {
  page.on('dialog', d => d.accept());
  await page.goto(URL_);
  const theme = 'Social barriers to accessing primary health care services in rural communities';
  const code = 'A very long descriptive code about the perceived lack of confidentiality at the local clinic';
  await page.fill('#q-text', 'q'); await page.fill('#q-study', 'S'); await page.fill('#q-code', code); await page.fill('#q-theme', theme);
  await page.click('#btn-add');
  const r = await page.evaluate(() => {
    const svg = document.querySelector('#tree');
    const rects = [...svg.querySelectorAll('rect')].map(e => e.getBBox());
    return [...svg.querySelectorAll('text')].filter(t => /social barriers|very long/i.test(t.textContent)).map(t => {
      const b = t.getBBox();
      const box = rects.find(q => b.x + b.width / 2 >= q.x && b.x <= q.x + q.width && Math.abs(b.y + b.height / 2 - (q.y + q.height / 2)) < 14);
      return { text: t.textContent, title: ((t.parentNode.querySelector(':scope > title')) || {}).textContent, l: b.x, r: b.x + b.width, boxL: box && box.x, boxR: box && box.x + box.width };
    });
  });
  expect(r.length).toBe(2);
  for (const t of r) {
    expect(t.boxL).not.toBeNull();
    expect(t.l).toBeGreaterThanOrEqual(t.boxL - 0.5);
    expect(t.r).toBeLessThanOrEqual(t.boxR + 0.5);
    expect([theme, code]).toContain(t.title);
  }
});
