import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Power of the studies: sunset funnel plot" panel of the funnel-plot page: what a user sees equals R
// (metaviz 0.4.0 viz_sunset and full-precision values; funnel-plot/validate/sunset-reference.json), results clear when
// an input changes, bad input is refused with a reason, and the funnel plot above is untouched.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'funnel-plot', 'validate', 'sunset-reference.json'), 'utf8'));
const get = (id) => ref.cases.find((c) => c.id === id);
const text = (c) => c.es.map((y, i) => `S${i + 1}, ${y}, ${c.se[i]}`).join('\n');
const rel = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(b), 1e-300));
test.beforeEach(async ({ page }) => { await page.goto('/funnel-plot/index.html'); });
const run = (page) => page.getByRole('button', { name: 'Draw sunset plot', exact: true });
const value = async (page, key) => Number(await page.locator(`#alm-sunset td[data-key="${key}"]`).getAttribute('data-value'));

test('keyboard user: the metaviz example data give R\'s power summaries, bands and caption', async ({ page }) => {
  const c = get('homeopath (metaviz, d)'), o = c.own;
  await expect(page.locator('#sun-out')).toBeHidden(); await expect(page.locator('#sun-csv')).toBeDisabled();
  await page.locator('#sun-data').fill(text(c)); await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#sun-status')).toHaveText('Calculated for 54 studies.');
  expect(rel(await value(page, 'summary'), c.summary)).toBeLessThan(1e-13); expect(rel(await value(page, 'medianPower'), o.med)).toBeLessThan(1e-13); expect(rel(await value(page, 'E'), o.E)).toBeLessThan(1e-13);
  expect(await value(page, 'O')).toBe(o.O); expect(rel(await value(page, 'pTes'), o['p.tes'])).toBeLessThan(1e-11); expect(rel(await value(page, 'pExcess'), o['p.excess'])).toBeLessThan(1e-11);
  expect(Math.abs(await value(page, 'R') - o.R)).toBeLessThan(1e-13); expect(rel(await value(page, 'd33'), o.d33)).toBeLessThan(1e-13); expect(rel(await value(page, 'd66'), o.d66)).toBeLessThan(1e-13);
  const steps = [10, 20, 30, 40, 60, 70, 80, 90];
  for (let j = 0; j < 8; j++) expect(rel(await value(page, 'band' + steps[j]), o['band.se'][j])).toBeLessThan(1e-12);
  await expect(page.locator('#sun-rcap')).toHaveText('Text metaviz prints under its plot: alpha = 0.05, delta = -0.25 | med[power] = 14.3%, d[33%] = 0.43, d[66%] = 0.67 | E = 9.45, O = 15, p[TES] = 0.047, R-Index = 0.8%');
  // the drawing: one circle per study with its power, nine bands from low power (bottom) to high (top), two wedges
  const pts = await page.locator('#sun-svg circle').evaluateAll((cs) => cs.map((x) => ({ x: Number(x.dataset.x), y: Number(x.dataset.y), p: Number(x.dataset.power), cx: Number(x.getAttribute('cx')), cy: Number(x.getAttribute('cy')) })));
  expect(pts.length).toBe(54); pts.forEach((q, i) => { expect(q.x).toBe(c.es[i]); expect(q.y).toBe(c.se[i]); expect(rel(q.p, o.power[i])).toBeLessThan(1e-13); });
  const bySe = [...pts].sort((a, b) => a.y - b.y); for (let i = 1; i < 54; i++) expect(bySe[i].cy).toBeGreaterThanOrEqual(bySe[i - 1].cy);          // larger SE is lower
  const bands = await page.locator('#sun-svg rect[data-band]').evaluateAll((rs) => rs.map((r) => ({ band: r.dataset.band, from: Number(r.dataset.from), to: Number(r.dataset.to), y: Number(r.getAttribute('y')), fill: r.getAttribute('fill') })));
  expect(bands.map((b) => b.band)).toEqual(['0 - 10', '10 - 20', '20 - 30', '30 - 40', '40 - 60', '60 - 70', '70 - 80', '80 - 90', '90 - 100']);
  expect(bands.map((b) => b.fill)).toEqual(ref.versions.colours);
  bands.forEach((b, j) => { if (j < 8) expect(rel(b.to, o['band.se'][j])).toBeLessThan(1e-12); if (j > 0) { expect(b.from).toBe(bands[j - 1].to); expect(b.y).toBeLessThan(bands[j - 1].y); } });
  expect(bands[8].to).toBe(0); expect(rel(bands[0].from, Math.max(...c.ylim))).toBeLessThan(1e-14);
  await expect(page.locator('#sun-svg polygon[data-sig]')).toHaveCount(2); await expect(page.locator('#sun-svg line[data-line="true-effect"]')).toHaveCount(0);
  await expect(page.locator('#sun-rcode')).toContainText('viz_sunset(dat)'); await expect(page.locator('#sun-svg')).toHaveAttribute('role', 'img');
});

test('an assumed true effect, another level and random-effects pooling follow R; a changed input clears the result', async ({ page }) => {
  const c = get('dat.raudenbush1985 (SMD) | true effect 0.3'), o = c.own;
  await page.locator('#sun-data').fill(text(c)); await page.locator('#sun-delta').fill('0.3'); await run(page).click();
  await expect(page.locator('#sun-status')).toHaveText(`Calculated for ${c.es.length} studies.`);
  expect(await value(page, 'delta')).toBe(0.3); expect(rel(await value(page, 'E'), o.E)).toBeLessThan(1e-13); expect(await value(page, 'O')).toBe(3);
  expect(rel(await value(page, 'pTes'), o['p.tes'])).toBeLessThan(1e-11); expect(await value(page, 'pExcess')).toBeGreaterThan(0.99);
  await expect(page.locator('#sun-notes')).toContainText('Fewer studies are significant than expected (3 against 8.08)'); await expect(page.locator('#sun-notes')).toContainText('not evidence of an excess');
  await expect(page.locator('#sun-svg line[data-line="true-effect"]')).toHaveCount(1); await expect(page.locator('#sun-rcode')).toContainText('viz_sunset(dat, true_effect = 0.3)');
  await page.locator('#sun-alpha').fill('0.01');
  await expect(page.locator('#sun-status')).toHaveText('Not calculated for the current input.'); await expect(page.locator('#sun-out')).toBeHidden(); await expect(page.locator('#sun-csv')).toBeDisabled();
  await page.locator('#sun-delta').fill(''); await run(page).click();
  const a = get('dat.raudenbush1985 (SMD) | alpha 0.01'); expect(rel(await value(page, 'medianPower'), a.own.med)).toBeLessThan(1e-12); expect(rel(await value(page, 'd33'), a.own.d33)).toBeLessThan(1e-13);
  await page.locator('#sun-alpha').fill('0.05'); await page.locator('#sun-method').selectOption('REML'); await expect(page.locator('#sun-out')).toBeHidden(); await run(page).click();
  const m = get('dat.raudenbush1985 (SMD) | REML'); expect(rel(await value(page, 'summary'), m['summary.tight'])).toBeLessThan(1e-9); expect(rel(await value(page, 'E'), m['own.tight'].E)).toBeLessThan(1e-8);
  await expect(page.locator('#sun-rcode')).toContainText('viz_sunset(dat, method = "REML")');
});

test('units: where metaviz prints d33 = 0 or "> 10" the page shows the value; all power 1 is said in words', async ({ page }) => {
  let c = get('simulated, small unit (SE around 0.002)');
  await page.locator('#sun-data').fill(text(c)); await run(page).click();
  expect(rel(await value(page, 'd33'), c.own.d33)).toBeLessThan(1e-13); await expect(page.locator('#sun-rcap')).toContainText('d[33%] = 0, d[66%] = 0.01');
  c = get('simulated, large unit (SE around 50)'); await page.locator('#sun-data').fill(text(c)); await run(page).click();
  expect(rel(await value(page, 'd66'), c.own.d66)).toBeLessThan(1e-13); await expect(page.locator('#sun-rcap')).toContainText('d[33%] = > 10, d[66%] = > 10');
  c = get('simulated, every study with power near 1'); await page.locator('#sun-data').fill(text(c)); await run(page).click();
  await expect(page.locator('#alm-sunset td[data-key="pTes"]')).toHaveText('not defined'); await expect(page.locator('#sun-notes')).toContainText('Every study has power 1');
});

test('bad input is refused with a reason; copy from the page\'s box; download; the funnel plot above is unchanged', async ({ page }) => {
  await page.locator('#btn-example').click();
  const before = await page.locator('#svg-host').innerHTML(), top = await page.locator('#f-data').inputValue();
  const refuse = async (t, re) => { await page.locator('#sun-data').fill(t); await run(page).click(); await expect(page.locator('#sun-status')).toHaveText(re); await expect(page.locator('#sun-out')).toBeHidden(); await expect(page.locator('#sun-csv')).toBeDisabled(); };
  await refuse('A; 0,2; 0,1', /^Not calculated: line 1 \("A; 0,2; 0,1"\) has a comma between digits/);
  await refuse('A, 0.2, 0', /the standard error must be positive/);
  await refuse('A, 0.2', /must have three entries/);
  await refuse('A, abc, 0.1', /the estimate "abc" is not a plain number/);
  await page.locator('#sun-data').fill('A, 0.2, 0.1\nB, 0.5, 0.2'); await page.locator('#sun-alpha').fill('0,05'); await run(page).click(); await expect(page.locator('#sun-status')).toContainText('decimal point, not a comma');
  await page.locator('#sun-alpha').fill('1'); await run(page).click(); await expect(page.locator('#sun-status')).toContainText('above 0 and below 1');
  await page.locator('#sun-alpha').fill('0.05'); await page.locator('#sun-delta').fill('x'); await run(page).click(); await expect(page.locator('#sun-status')).toContainText('must be a number');
  await page.locator('#sun-delta').fill('');
  await page.getByRole('button', { name: 'Use the studies from the top of the page', exact: true }).click();
  await expect(page.locator('#sun-status')).toHaveText('Studies copied. Not calculated.'); expect(await page.locator('#sun-data').inputValue()).toBe(top);
  await run(page).click(); await expect(page.locator('#sun-status')).toHaveText(/^Calculated for \d+ studies\.$/);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#sun-csv').click()]);
  expect(dl.suggestedFilename()).toBe('sunset-funnel-power.csv');
  const csv = readFileSync(await dl.path(), 'utf8').trim().split('\n');
  expect(csv[0]).toBe('section,item,effect,se,p_two_sided,power,value'); expect(csv).toContain('summary,median power,,,,,' + (await value(page, 'medianPower'))); expect(csv.filter((l) => l.startsWith('power band,')).length).toBe(8);
  expect(await page.locator('#svg-host').innerHTML()).toBe(before); expect(await page.locator('#f-data').inputValue()).toBe(top);
  // the panel's inputs are not written to the page's saved state
  await page.locator('#sun-data').fill('Zebra, 0.123456, 0.2\nB, 0.5, 0.2'); await page.waitForTimeout(900);
  expect(await page.evaluate(() => Object.keys(localStorage).map((k) => localStorage.getItem(k)).join('|'))).not.toContain('Zebra');
});

test('phone width: the panel does not widen the page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 }); const before = await page.evaluate(() => document.documentElement.scrollWidth);
  await run(page).click(); await expect(page.locator('#sun-status')).toHaveText('Calculated for 10 studies.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(before);
  const sec = await page.locator('#alm-sunset').boundingBox(), b = await page.locator('#sun-svg').boundingBox(); expect(b.x + b.width).toBeLessThanOrEqual(sec.x + sec.width + 0.5); expect(b.width).toBeGreaterThan(250);
});

test('alpha 0.1: the 10-20% power band is drawn (power 0.113 at SE 1.1 for an effect of 0.3)', async ({ page }) => {
  await page.locator('#sun-data').fill('A, 0.4, 0.3\nB, 0.2, 0.6\nC, 0.5, 1.1\nD, 0.1, 1.4');
  await page.locator('#sun-alpha').fill('0.1'); await page.locator('#sun-delta').fill('0.3'); await run(page).click();
  await expect(page.locator('#sun-status')).toContainText('Calculated');
  const bands = await page.locator('#sun-svg rect[data-band]').evaluateAll((rs) => rs.map((r) => ({ band: r.dataset.band, from: Number(r.dataset.from), to: Number(r.dataset.to) })));
  const b = bands.find((x) => x.band === '10 - 20');
  expect(b, JSON.stringify(bands)).toBeTruthy();
  expect(b.from).toBeGreaterThan(b.to);
});
