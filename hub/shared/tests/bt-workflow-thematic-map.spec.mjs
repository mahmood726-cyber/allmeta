/** thematic-synthesis: every code is drawn inside the map, however many themes there are. */
import { test, expect } from '@playwright/test';

const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('30 one-code themes: the last code is inside the drawing', async ({ page }) => {
  await page.goto(BASE + '/thematic-synthesis/');
  for (let i = 1; i <= 30; i++) {
    await page.fill('#q-text', 'quote ' + i);
    await page.fill('#q-code', 'code ' + i);
    await page.fill('#q-theme', 'theme ' + i);
    await page.click('#btn-add');
  }
  const { lowest, height } = await page.evaluate(() => {
    const svg = document.getElementById('tree');
    const lowest = Math.max(...[...svg.querySelectorAll('rect')].map(r => +r.getAttribute('y') + +r.getAttribute('height')));
    return { lowest, height: svg.viewBox.baseVal.height };
  });
  expect(lowest).toBeLessThanOrEqual(height);
});
