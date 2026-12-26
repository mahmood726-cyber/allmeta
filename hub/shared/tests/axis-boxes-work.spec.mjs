/** Every axis box offered on a page (min, max, log) either changes the plot or is shown disabled. */
import { test, expect } from '@playwright/test';

const PAGES = { 'funnel-plot': '#svg-host svg', 'meta-regression': '#svg-host svg', copas: '#plot', bucher: '#plot', 'pubbias-tests': '#funnel', 'pet-peese': '#funnel', hsroc: '#sroc-host svg' };
for (const [app, plot] of Object.entries(PAGES)) {
  test(`${app}: no axis box does nothing`, async ({ page }) => {
    await page.goto(`/${app}/`);
    if (await page.locator('#btn-run').count()) await page.locator('#btn-run').click();
    await expect(page.locator(plot).locator('circle, rect, polyline').first()).toBeAttached({ timeout: 20000 });
    await page.waitForTimeout(500);
    const picture = () => page.locator(plot).first().evaluate(e => e.innerHTML);
    const boxes = page.locator('#alm-axis-mount input');
    const n = await boxes.count(), dead = [];
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      const box = boxes.nth(i);
      if (await box.isDisabled()) { expect(await box.getAttribute('title')).toBeTruthy(); continue; }
      const edge = await box.getAttribute('data-edge'), name = `${await box.getAttribute('data-axis')} ${edge}`, before = await picture();
      const change = async v => { if (edge === 'log') await box.click(); else { await box.fill(v); await box.press('Tab'); } };
      // pet-peese's y axis is the standard error, which starts at 0: a negative minimum is read as 0 there (#2098).
      const low = app === 'pet-peese' && name.startsWith('y') ? '0.05' : '-3.7';
      await change(edge === 'min' ? low : '97');
      await page.waitForTimeout(400);
      if (await picture() === before) dead.push(name);
      await change('');
      await page.waitForTimeout(400);
      expect(await picture(), `${name}: clearing the box restores the plot`).toBe(before);
    }
    expect(dead).toEqual([]);
  });
}

test('pet-peese: chosen limits set the plot range, and the axis values agree with the points', async ({ page }) => {
  await page.goto('/pet-peese/');
  await page.locator('#btn-run').click();
  await page.locator('#alm-axis-mount input[data-axis="x"][data-edge="min"]').fill('-1');
  await page.locator('#alm-axis-mount input[data-axis="x"][data-edge="max"]').fill('2');
  await page.locator('#alm-axis-mount input[data-axis="x"][data-edge="max"]').press('Tab');
  await expect(page.locator('#funnel .funnel-xtick').first()).toHaveText('-1.0');
  await expect(page.locator('#funnel .funnel-xtick').last()).toHaveText('2.0');
  const r = await page.evaluate(() => {
    const t = [...document.querySelectorAll('#funnel .funnel-xtick')].map(e => [Number(e.textContent), Number(e.getAttribute('x'))]), a = t[0], b = t[t.length - 1];
    return { drawn: [...document.querySelectorAll('#funnel circle[opacity]')].map(c => a[0] + (Number(c.getAttribute('cx')) - a[1]) / (b[1] - a[1]) * (b[0] - a[0])), rows: window.__almValidatorStudies().map(s => s.est ?? s.yi ?? s.te) };
  });
  expect(r.drawn.length).toBe(r.rows.length);
  r.drawn.forEach((v, i) => expect(v).toBeCloseTo(r.rows[i], 6));
});

test('hsroc: the legend is outside the ROC plot, so its dots are not read as studies', async ({ page }) => {
  await page.goto('/hsroc/');
  await expect(page.locator('#sroc-host svg circle').first()).toBeAttached();
  const r = await page.evaluate(() => {
    const svg = document.querySelector('#sroc-host svg'), vb = svg.getAttribute('viewBox').split(' ').map(Number);
    const legend = [...svg.querySelectorAll('circle')].filter(c => !c.querySelector('title')).map(c => Number(c.getAttribute('cy')));
    const word = [...svg.querySelectorAll('text')].find(t => t.textContent === 'summary').getBBox();
    return { legend, bottom: word.y + word.height, height: vb[3] };
  });
  expect(r.legend.length).toBe(2);
  for (const cy of r.legend) expect(cy).toBeGreaterThan(445); // the plot area ends at y = 445
  expect(r.bottom).toBeLessThanOrEqual(r.height);
});
