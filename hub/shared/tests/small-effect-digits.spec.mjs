/** Effects per small unit (0.0012, SE 0.0004) must stay readable: not "0.00 [0.00, 0.00]" on an axis of 0.00s. */
import { test, expect } from '@playwright/test';

const ROWS = [['A', 0.0012, 0.0004], ['B', 0.0021, 0.0005], ['C', -0.0004, 0.0006], ['D', 0.0015, 0.0003]];
const put = async (page, id, value) => { await page.locator(id).fill(value); await page.locator(id).dispatchEvent('change'); };
const ticks = page => page.evaluate(() => [...document.querySelectorAll('#svg-host svg text')]
  .filter(t => /^(9|10)$/.test(t.getAttribute('font-size')) && /^-?\d+(\.\d+)?$/.test(t.textContent)).map(t => [t.getAttribute('text-anchor'), t.textContent]));

test('forest-plot: numbers, tau2 and axis of the plot and the cards', async ({ page }) => {
  await page.goto('/forest-plot/');
  await put(page, '#f-data', ROWS.map(r => r.join(', ')).join('\n'));
  const svg = page.locator('#svg-host svg');
  // metafor 4.8: rma(yi, sei = sei, method = "FE") 0.001303 [0.000904, 0.001702]
  await expect(svg).toContainText('0.0012 [0.0004, 0.0020]');
  await expect(svg).toContainText('0.0013 [0.0009, 0.0017]');
  await expect(svg.locator('desc')).not.toContainText('0.00 (95%');
  await expect(page.locator('#stats-wrap')).toContainText('8.26e-7 [5.57e-8, 1.55e-5]');   // metafor PM; Q-profile of the same data x 1000, /1e6
  const t = await ticks(page);
  expect(t.length).toBeGreaterThan(2);
  expect(new Set(t.map(x => x[1])).size).toBe(t.length);
  await page.locator('#f-scale').selectOption('exp');
  const e = await ticks(page);
  expect(new Set(e.map(x => x[1])).size).toBe(e.length);
});

test('forest-plot: ordinary data keep two decimals, and the tick at 0 is not "-0.00"', async ({ page }) => {
  await page.goto('/forest-plot/');
  await put(page, '#f-data', 'A, -0.3, 0.1');
  await expect(page.locator('#svg-host svg')).toContainText('-0.30 [-0.50, -0.10]');
  expect((await ticks(page)).map(x => x[1])).toEqual(['-0.50', '-0.40', '-0.30', '-0.20', '-0.10', '0.00']);
});

for (const [slug, view] of [['funnel-plot'], ['cumulative-subgroup', 'cumulative'], ['cumulative-subgroup', 'subgroup']]) {
  test(`${slug} ${view || ''}: every axis tick reads differently`, async ({ page }) => {
    await page.goto(`/${slug}/`);
    await put(page, '#f-data', ROWS.map((r, i) => view ? [...r, 2001 + i, i % 2 ? 'G1' : 'G2'].join(', ') : r.join(', ')).join('\n'));
    if (view) await page.locator('#f-view').selectOption(view);
    const t = (await ticks(page)).filter(x => /\./.test(x[1]));
    expect(t.length).toBeGreaterThan(2);
    for (const side of ['middle', 'end']) {
      const own = t.filter(x => x[0] === side).map(x => x[1]);
      expect(new Set(own).size, `${side}: ${own}`).toBe(own.length);
    }
  });
}
