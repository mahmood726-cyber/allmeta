/** The rob traffic-light figure must show every study label whole and inside the drawing. */
import { test, expect } from '@playwright/test';
const APP = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '') + '/rob/';
const add = async (page, label) => { await page.fill('#add-label', label); await page.selectOption('#add-framework', 'ROBINS-I'); await page.click('#btn-add'); };

test('long study labels are whole, distinct and inside the figure', async ({ page }) => {
  await page.goto(APP);
  const labels = ['EMPEROR-Preserved Trial Investigators 2021', 'EMPEROR-Preserved Trial Investigators 2022'];
  for (const l of labels) await add(page, l);
  const r = await page.evaluate(() => {
    const svg = document.getElementById('traffic'), vb = svg.viewBox.baseVal;
    return [...svg.querySelectorAll('text')].map((t) => { const b = t.getBBox(); return { text: t.textContent, inside: b.x >= 0 && b.x + b.width <= vb.width }; });
  });
  for (const l of labels) expect(r.map((x) => x.text)).toContain(l + ' (ROBINS-I)');
  expect(r.filter((x) => !x.inside)).toEqual([]);
});
test('a figure with short labels keeps its size', async ({ page }) => {
  await page.goto(APP);
  await add(page, 'Smith 2019');
  expect(await page.getAttribute('#traffic', 'viewBox')).toBe('0 0 690 124');
});
