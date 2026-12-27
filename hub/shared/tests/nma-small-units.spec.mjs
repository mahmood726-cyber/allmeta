import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
// nma: effects in small units (for example events per person-day) were printed with three decimals whatever their
// size: "-0.001 (-0.001 to -0.000)" beside p < 0.0001, -0.000 beside p = 0.0046, and τ² 0.0000 when it was not zero.
// Reference: netmeta 3.4.0, netmeta(TE, seTE, treat1, treat2, studlab, method.tau = "DL", reference.group = "P").
const ROWS = [['S1', 'P', 'X', -0.00031, 0.00012], ['S2', 'P', 'X', -0.00092, 0.00015], ['S3', 'P', 'Y', -0.0002, 0.0001], ['S4', 'X', 'Y', 0.0001, 0.00017]];
const data = (k) => ROWS.map(([s, a, b, y, se]) => [s, a, b, Number((y * k).toPrecision(12)), Number((se * k).toPrecision(12))].join(', ')).join('\n');
const errors = [];
test.beforeEach(async ({ page }) => { errors.length = 0; page.on('pageerror', (e) => errors.push(String(e))); await page.goto('/nma/index.html'); });
test.afterEach(() => expect(errors).toEqual([]));

async function run(page, k, model, scale = 'log') {
  await page.selectOption('#f-model', model); await page.selectOption('#f-scale', scale);
  await page.fill('#f-data', data(k)); await page.click('#btn-run');
  await page.selectOption('#f-ref', 'P'); await page.click('#btn-run');
  return page.evaluate(() => ({
    ref: [...document.querySelectorAll('#ref-host tbody tr')].map((r) => r.cells[1].textContent),
    league: document.querySelector('#league-host').textContent, het: document.querySelector('#het-host').textContent, stats: document.querySelector('.stats').textContent,
  }));
}

test('small units: estimates, limits and τ² show their digits, as netmeta', async ({ page }) => {
  const c = await run(page, 1, 'fe');
  expect(c.ref).toEqual(['-0.000502 (-0.000668 to -0.000336)', '-0.000252 (-0.000426 to -0.000078)']);
  expect(c.league).toContain('-0.000502[-0.000668, -0.000336]');
  const r = await run(page, 1, 're');
  expect(r.ref).toEqual(['-0.000543 (-0.000947 to -0.000140)', '-0.000311 (-0.000798 to 0.000177)']);
  expect(r.het).toContain('8.750e-8, 0.0002958');
  expect(r.stats).toContain('8.750e-8');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-league')]);
  expect(readFileSync(await dl.path(), 'utf8')).toContain('"-0.0005432 [-0.0009468, -0.0001396]"');
  expect((await run(page, 1, 'fe', 'exp')).ref[0]).toBe('0.99950 (0.99933 to 0.99966)');
});

test('the displays panel forest uses the same digits', async ({ page }) => {
  await run(page, 1, 'fe'); await page.click('#nd-run');
  await expect(page.locator('#nd-forest svg')).toContainText('-0.000502 (-0.000668 to -0.000336)');
  // The longer numbers do not run into the plot.
  const gap = await page.evaluate(() => { const s = document.querySelector('#nd-forest svg');
    const left = Math.min(...[...s.querySelectorAll('text[text-anchor="end"]')].slice(1).map((t) => t.getBBox().x));
    return left - Math.max(...[...s.querySelectorAll('line')].map((l) => Number(l.getAttribute('x2')))); });
  expect(gap).toBeGreaterThan(0);
});

test('ordinary units keep their three decimals (four in the CSV)', async ({ page }) => {
  const c = await run(page, 1000, 'fe');
  expect(c.ref).toEqual(['-0.502 (-0.668 to -0.336)', '-0.252 (-0.426 to -0.078)']);
  const r = await run(page, 1000, 're');
  expect(r.het).toContain('0.0875, 0.2958');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-league')]);
  expect(readFileSync(await dl.path(), 'utf8')).toContain('"-0.5432 [-0.9468, -0.1396]"');
});
