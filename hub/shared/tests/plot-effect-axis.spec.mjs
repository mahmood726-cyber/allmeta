/** The multilevel forest plot, the Copas plot and the publication-bias funnel carry axes whose ticks agree with the drawn marks. */
import { test, expect } from '@playwright/test';

const put = async (page, id, value) => { await page.locator(id).fill(value); await page.locator('#btn-run').click(); };
// value at a pixel, from two ticks (log = read on the log scale)
const reader = (ticks, log) => px => {
  const f = v => log ? Math.log(v) : v, a = ticks[0], b = ticks[ticks.length - 1];
  const u = f(a.v) + (px - a.p) / (b.p - a.p) * (f(b.v) - f(a.v));
  return log ? Math.exp(u) : u;
};
const readTicks = (page, sel, coord) => page.evaluate(([sel, coord]) => [...document.querySelectorAll(sel)]
  .map(t => ({ v: Number(t.textContent), p: Number(t.getAttribute(coord)) })), [sel, coord]);

const ML = [[1, 0.35, 0.05, 'a'], [1, 0.62, 0.08, 'b'], [2, 1.4, 0.1, 'c'], [3, 0.9, 0.2, 'd'], [4, 0.5, 0.1, 'e']];
for (const log of [false, true]) {
  test(`multilevel-ma forest: ${log ? 'log' : 'linear'} axis ticks place every estimate at its value`, async ({ page }) => {
    await page.goto('/multilevel-ma/');
    await put(page, '#src', ML.map(r => r.join(', ')).join('\n'));
    if (log) await page.locator('#alm-axis-mount input[data-edge="log"]').check();
    await expect(page.locator('#forest .forest-tick').first()).toBeAttached();
    const ticks = await readTicks(page, '#forest .forest-tick', 'x');
    expect(ticks.length).toBeGreaterThan(2);
    const at = reader(ticks, log);
    const mid = await page.evaluate(() => [...document.querySelectorAll('#forest rect')].map(r => Number(r.getAttribute('x')) + 3.5));
    expect(mid.length).toBe(ML.length);
    mid.forEach((px, i) => expect(at(px)).toBeCloseTo(ML[i][1], 6));
    await expect(page.locator('#forest')).toContainText(log ? '(log axis)' : 'dashed line: 0');
  });
}

test('multilevel-ma forest: with chosen limits the marks stay in the plot, and a long label is shortened', async ({ page }) => {
  await page.goto('/multilevel-ma/');
  const long = 'Six-minute walking distance at 12 months, intention to treat';
  await put(page, '#src', ML.map((r, i) => [r[0], r[1], r[2], i ? r[3] : long.replace(',', ';')].join(', ')).join('\n'));
  await page.locator('#alm-axis-mount input[data-edge="min"]').fill('0.45');
  await page.locator('#alm-axis-mount input[data-edge="max"]').fill('1.2');
  await expect(page.locator('#forest rect[clip-path]').first()).toBeAttached();
  const r = await page.evaluate(() => {
    const xs = document.querySelector('#forest clipPath polyline').getAttribute('points').split(' ').map(p => Number(p.split(',')[0])), box = [Math.min(...xs), Math.max(...xs)];
    const axis = document.querySelector('#forest .forest-axis');
    const label = [...document.querySelectorAll('#forest text')].find(t => t.querySelector('title'));
    return { box, axis: [Number(axis.getAttribute('x1')), Number(axis.getAttribute('x2'))], marks: document.querySelectorAll('#forest > [clip-path]').length, title: label.querySelector('title').textContent, left: label.getBBox().x };
  });
  expect(r.box).toEqual(r.axis);
  expect(r.marks).toBe(2 * ML.length + 1);
  expect(r.title).toBe(long.replace(',', ';'));
  expect(r.left).toBeGreaterThanOrEqual(0);
});

for (const [name, scale] of [['ordinary', 1], ['small', 0.002]]) {
  test(`copas: effect axis, ${name} effects`, async ({ page }) => {
    await page.goto('/copas/');
    const te = [0.25, 0.18, 0.40, 0.30, 0.12, 0.55, 0.22, 0.32, 0.45, 0.28], se = [0.08, 0.10, 0.15, 0.09, 0.07, 0.20, 0.08, 0.12, 0.17, 0.10];
    await put(page, '#src', te.map((t, i) => `${+(t * scale).toFixed(9)}, ${+(se[i] * scale).toFixed(9)}`).join('\n'));
    await expect.poll(() => page.evaluate(() => { try { return window._almLastCopas().te_random; } catch { return null; } }), { timeout: 20000 }).toBeLessThan(0.35 * scale);
    await expect(page.locator('#plot .copas-ytick').first()).toBeAttached();
    const ticks = (await readTicks(page, '#plot .copas-ytick', 'y')).map(t => ({ v: t.v, p: t.p - 3.5 }));
    expect(ticks.length).toBeGreaterThan(2);
    const at = reader(ticks, false);
    const got = await page.evaluate(() => ({ cy: [...document.querySelectorAll('#plot circle[r="4"]')].map(c => Number(c.getAttribute('cy'))), te: window._almLastCopas().orthogonal_line.map(r => r.te_adj) }));
    expect(got.cy.length).toBe(got.te.length);
    got.cy.forEach((y, i) => expect(at(y) / scale).toBeCloseTo(got.te[i] / scale, 5));
    // the ticks span the plot: the curve and its band are not squeezed into a flat line
    expect(ticks[0].p - ticks[ticks.length - 1].p).toBeGreaterThan(110);
  });
}

for (const [name, scale] of [['ordinary', 1], ['small', 0.002]]) {
  test(`pubbias-tests funnel: both axes, ${name} effects`, async ({ page }) => {
    await page.goto('/pubbias-tests/');
    const rows = [[0.25, 0.08], [0.18, 0.10], [0.40, 0.15], [0.30, 0.09], [0.12, 0.07], [0.55, 0.20], [0.22, 0.12]].map(r => r.map(v => +(v * scale).toFixed(9)));
    await put(page, '#src', rows.map(r => r.join(', ')).join('\n'));
    await expect.poll(() => page.locator('#funnel circle').count()).toBe(rows.length);
    await expect(page.locator('#funnel .funnel-xtick').first()).toBeAttached();
    const xt = await readTicks(page, '#funnel .funnel-xtick', 'x'), yt = (await readTicks(page, '#funnel .funnel-ytick', 'y')).map(t => ({ v: t.v, p: t.p - 3.5 }));
    expect(xt.length).toBeGreaterThan(2); expect(yt.length).toBeGreaterThan(2);
    const atX = reader(xt, false), atY = reader(yt, false);
    const c = await page.evaluate(() => [...document.querySelectorAll('#funnel circle')].map(c => [Number(c.getAttribute('cx')), Number(c.getAttribute('cy'))]));
    c.forEach(([x, y], i) => { expect(atX(x) / scale).toBeCloseTo(rows[i][0] / scale, 5); expect(atY(y) / scale).toBeCloseTo(rows[i][1] / scale, 5); });
    expect(Math.max(...c.map(p => p[0])) - Math.min(...c.map(p => p[0]))).toBeGreaterThan(250);
    // chosen limits: points outside them are clipped to the plot area
    await page.locator('#alm-axis-mount input[data-axis="x"][data-edge="max"]').fill(String(0.3 * scale));
    await page.locator('#alm-axis-mount input[data-axis="x"][data-edge="max"]').press('Tab');
    await expect(page.locator('#funnel circle[clip-path="url(#pubbias-funnel-plot)"]')).toHaveCount(rows.length);
  });
}
