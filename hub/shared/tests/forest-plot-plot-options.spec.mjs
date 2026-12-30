import { test, expect } from '@playwright/test';
// Forest plot "Plot options": defaults leave the plot unchanged; options change the drawing; axis limits are
// entered as shown (ratios on the exponentiated scale); the SVG download carries the chosen settings.
test.beforeEach(async ({ page }) => {
  await page.goto('/forest-plot/index.html');
  await page.evaluate(() => localStorage.clear());
  await page.click('#btn-example');
});
const svgOf = page => page.locator('#svg-host').innerHTML();
const setOpt = (page, patch) => page.evaluate(p => window.AlmForestOpts.set(p), patch);

test('there are at least 80 settings and the defaults reproduce the plain plot', async ({ page }) => {
  expect(await page.evaluate(() => window.AlmForestOpts.count)).toBeGreaterThanOrEqual(80);
  expect(await page.locator('#svg-host svg text[text-anchor="middle"]').count()).toBeGreaterThan(6);   // ticks are automatic
  const before = await svgOf(page);
  await setOpt(page, { sortBy: 'input', markerShape: 'square' });
  expect(await svgOf(page)).toBe(before);
  expect(await page.evaluate(() => Object.keys(window.AlmForestOpts.changed()).length)).toBe(0);
});

test('sorting, shape, weight column, ticks and axis labels change the drawing', async ({ page }) => {
  await setOpt(page, { sortBy: 'est-asc', markerShape: 'circle', showWeight: true, showSE: true, axisLabelLeft: 'Favours drug', axisLabelRight: 'Favours control', gridlines: true, zebra: true });
  const svg = await svgOf(page);
  expect(svg).toContain('<circle');
  expect(svg).toContain('Weight');
  expect(svg).toContain('Favours drug');
  const ests = await page.evaluate(() => window._almLastStudies().map(s => s.est).sort((a, b) => a - b));
  const labs = await page.evaluate(() => window._almLastStudies().slice().sort((a, b) => a.est - b.est).map(s => s.label));
  const order = [...svg.matchAll(/text-anchor="end" font-size="12"[^>]*>([^<]+)</g)].map(m => m[1]).slice(0, labs.length);
  expect(order).toEqual(labs.map(l => l.replace(/&/g, '&amp;')));
  expect(ests.length).toBeGreaterThan(2);
});

test('on the exponentiated scale limits and ticks are ratios', async ({ page }) => {
  await page.selectOption('#f-scale', 'exp');
  await setOpt(page, { axisMin: 0.25, axisMax: 4, axisTicks: '0.25, 0.5, 1, 2, 4' });
  const labels = await page.locator('#svg-host svg text[text-anchor="middle"]').allTextContents();
  for (const t of ['0.25', '0.50', '1.00', '2.00', '4.00']) expect(labels.join('|')).toMatch(new RegExp('(^|\\|)' + t.replace('.', '\\.') + '(\\||$)'));
});

test('reversing the axis mirrors the marks', async ({ page }) => {
  const x0 = await page.evaluate(() => { const r = document.querySelector('#svg-host svg rect[fill="#2c5e8a"]'); return +r.getAttribute('x'); });
  await setOpt(page, { axisReverse: true });
  const x1 = await page.evaluate(() => { const r = document.querySelector('#svg-host svg rect[fill="#2c5e8a"]'); return +r.getAttribute('x'); });
  expect(x1).not.toBe(x0);
});

test('presets and the panel controls work; the download carries the settings', async ({ page }) => {
  await page.locator('#fpx-panel > summary').click();
  await page.selectOption('#fpx-preset', 'RevMan 5');
  expect(await svgOf(page)).toContain('#2e7d32');
  await page.locator('#fpx-axisMin').fill('-2');
  await page.locator('#fpx-axisMax').fill('2');
  const dl = page.waitForEvent('download');
  await page.click('#btn-svg');
  const d = await dl;
  const text = require_fs(await d.path());
  expect(text).toContain('#2e7d32');
  expect(await page.evaluate(() => window.__almSnapshot().plotOpts)).toContain('axisMin');
  await page.click('#fpx-reset');
  expect(await page.evaluate(() => Object.keys(window.AlmForestOpts.changed()).length)).toBe(0);
});
import { readFileSync } from 'node:fs';
function require_fs(p) { return readFileSync(p, 'utf8'); }

test('more settings: highlight, opacity, frame, border, header colour, reference label', async ({ page }) => {
  await setOpt(page, { highlightSig: true, markerOpacity: 0.5, plotFrame: true, pageBorder: true, headerColor: '#ff0000', refLabel: 'No effect', hetPrefix: 'Heterogeneity:' });
  const svg = await svgOf(page);
  for (const t of ['opacity="0.5"', 'fill="#ff0000"', 'No effect', 'Heterogeneity:', 'stroke="#cbd2d9"']) expect(svg).toContain(t);
});

test('typed colours cannot add markup, the largest mark is never below the smallest, columns stay inside', async ({ page }) => {
  await setOpt(page, { diamondOutlineColor: 'red" onload="1', markerOutline: '"/><script>1</script>' });
  expect(await page.locator('#svg-host [onload], #svg-host script').count()).toBe(0);
  await setOpt(page, { diamondOutlineColor: '', markerOutline: '', markerMin: 12, markerMax: 4, showWeight: true, showSE: true, marginRight: 150 });
  const r = await page.evaluate(() => {
    const svg = document.querySelector('#svg-host svg'), W = svg.viewBox.baseVal.width;
    return { widths: [...svg.querySelectorAll('rect[fill="#2c5e8a"]')].map(e => +e.getAttribute('width')),
      over: [...svg.querySelectorAll('text')].filter(t => { const b = t.getBBox(); return b.x + b.width > W + 1; }).length };
  });
  expect(Math.min(...r.widths)).toBe(12);
  expect(Math.max(...r.widths)).toBe(12);
  expect(r.over).toBe(0);
});

test('a preset does not relabel the plot of the pooling options, which may use another method', async ({ page }) => {
  await page.locator('#fpx-panel > summary').click();
  await page.selectOption('#fpx-preset', 'RevMan 5');
  const [own, other] = await page.evaluate(() => [document.querySelector('#svg-host').innerHTML,
    window.__almForestPoolingSvg(window._almLastRE(), { re: 'RE (DL, Wald)', pi: '95% PI' })]);
  expect(own).toContain('Total (95% CI, HKSJ)');
  expect(other).toContain('RE (DL, Wald)');
  expect(other).not.toContain('HKSJ)</text>');
  expect(other).not.toContain('IV, Random');
});

test('meta-style extras: lower/upper/z/p columns, decimal comma, minus sign, padding, symmetric axis, k suffix, scale', async ({ page }) => {
  await setOpt(page, { showLower: true, showUpper: true, showZ: true, showP: true, decimalMark: ',', minusStyle: 'minus', pooledShowK: true, padRowsTop: 1, padRowsBottom: 1, axisSymmetric: true, axisTickAtNull: true, plotHeader: 'Effect', headerLine: true, labelAlign: 'left', labelMaxChars: 8, figureScale: 2 });
  const svg = await svgOf(page);
  for (const t of ['>Lower<', '>Upper<', '>z<', '>p<', '\u2212', '(k=', '>Effect<']) expect(svg).toContain(t);
  expect(svg).not.toMatch(/>-?\d+\.\d\d \[/);
  const r = await page.evaluate(() => { const s = document.querySelector('#svg-host svg'); return [+s.getAttribute('width') / s.viewBox.baseVal.width, s.querySelectorAll('text').length]; });
  expect(r[0]).toBe(2);
});

test('the p-value column matches the normal distribution', async ({ page }) => {
  await setOpt(page, { showP: true, pDecimals: 6 });
  const got = await page.evaluate(() => {
    const st = window._almLastStudies()[0];
    return [...document.querySelectorAll('#svg-host svg text')].map(t => t.textContent).filter(t => /^(<)?0\.\d{6}$/.test(t))[0] + '|' + st.est / st.se;
  });
  const [ptxt, z] = got.split('|');
  // two-sided p from erfc via a high-precision reference (series)
  const x = Math.abs(+z) / Math.SQRT2; let sum = x, term = x;
  for (let n = 1; n < 100; n++) { term *= -x * x / n; sum += term / (2 * n + 1); }
  expect(+ptxt).toBeCloseTo(1 - 2 / Math.sqrt(Math.PI) * sum, 6);
});

test('decimal comma: limits are parted by ";" and the prediction interval follows; z and p use the null value of the page', async ({ page }) => {
  await setOpt(page, { decimalMark: ',', minusStyle: 'minus', showLower: true, showZ: true, showP: true, pDecimals: 6 });
  const read = () => page.locator('#svg-host svg text').allTextContents();
  const t = await read();
  const pi = t.filter(x => /^\[/.test(x));
  expect(pi).toHaveLength(1);
  expect(pi[0]).toMatch(/^\[\u2212?\d+,\d+; \u2212?\d+,\d+\]$/);
  expect(t.filter(x => /\d,\d+, /.test(x) && /\[/.test(x))).toEqual([]);
  const first = await page.evaluate(() => { const s = window._almLastStudies()[0]; return [s.est, s.se]; });
  await page.locator('#f-null').fill('0.3');
  await page.locator('#f-null').dispatchEvent('input');
  const z = ((first[0] - 0.3) / first[1]).toFixed(2).replace('.', ',').replace('-', '\u2212');
  await expect.poll(read).toContain(z);
});
