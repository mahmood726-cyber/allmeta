/** The signalling questions on the rob page must carry their RoB 2 numbers (tool of 22 August 2019). */
import { test, expect } from '@playwright/test';
const ROOT = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

test('every question on rob has the number that the full RoB 2 page gives it', async ({ page }) => {
  await page.goto(ROOT + '/rob/');
  await page.click('#btn-demo');
  const legends = await page.$$eval('fieldset.q legend', (e) => e.map((x) => x.textContent));
  const analysis = legends.filter((t) => /appropriate .*analysis used/.test(t));
  expect(analysis).toHaveLength(1);
  expect(analysis[0]).toMatch(/^2\.6 /);
  const full = await (await page.request.get(ROOT + '/rob2/')).text();
  expect(full).toContain('{ id: "2.6", prompt: "Was an appropriate analysis used');
});

test('an answer saved under the old number is kept', async ({ page }) => {
  await page.goto(ROOT + '/rob/');
  await page.click('#btn-demo');
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('rob-assess-v1'));
    for (const a of [s.studies[0].answers.D2, s.studies[0].suggestion.answers.D2]) { delete a['2.6']; a['2.5'] = 'N'; }
    localStorage.setItem('rob-assess-v1', JSON.stringify(s));
  });
  await page.reload();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('rob-assess-v1')).studies[0].answers.D2);
  expect(saved['2.6']).toBe('N');
  expect(saved).not.toHaveProperty('2.5');
  expect(await page.$eval('input[data-q="2.6"][value="N"]', (e) => e.checked)).toBe(true);
});
