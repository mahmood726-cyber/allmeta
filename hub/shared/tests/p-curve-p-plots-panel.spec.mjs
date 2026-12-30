import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Albatross and Schweder–Spjøtvoll plots" panel of the p-curve page: the positions a user sees are the ones R's
// metap 1.14 plots (p-curve/validate/p-plots-reference.json, produced by p-plots-reference.R), results clear when an
// input changes, bad input is refused with a reason, and the other panels of the page are untouched.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'p-curve', 'validate', 'p-plots-reference.json'), 'utf8'));
const alb = (id) => ref.albatross.find((c) => c.id === id);
const rel = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(b), 1e-300));
test.beforeEach(async ({ page }) => { await page.goto('/p-curve/index.html'); });
const run = (page) => page.getByRole('button', { name: 'Draw the plots', exact: true });
const value = async (page, key) => Number(await page.locator(`#pp-body td[data-key="${key}"]`).getAttribute('data-value'));
const points = (page) => page.locator('#pp-albatross circle').evaluateAll((cs) => cs.map((c) => ({ study: Number(c.dataset.study), x: Number(c.dataset.x), y: Number(c.dataset.y), cx: Number(c.getAttribute('cx')), cy: Number(c.getAttribute('cy')) })));

test('keyboard user: the example is drawn where metap draws it, with both lines of the Schweder plot', async ({ page }) => {
  const c = alb('zhang, smd contours, sqrt'), s = ref.schweder.find((x) => !x.error && x.frac === 0.5 && x.input.length === 22 && x.input[0] === c.p[0]);
  await expect(page.locator('#pp-out')).toBeHidden(); await expect(page.locator('#pp-csv')).toBeDisabled();
  // the example in the box is the data set R ships (dat.metap$zhang)
  expect((await page.locator('#pp-data').inputValue()).split('\n').slice(1).map((l) => l.split(' ').map(Number))).toEqual(c.p.map((p, i) => [Number(p.toPrecision(4)), c.n[i]]));
  await page.locator('#pp-data').fill('p n\n' + c.p.map((p, i) => `${p} ${c.n[i]}`).join('\n'));   // at R's full precision for the comparison
  await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#pp-status')).toHaveText('Calculated for 22 studies.');
  const pts = await points(page); expect(pts.length).toBe(22);
  pts.forEach((q, i) => { expect(q.study).toBe(i + 1); expect(Math.abs(q.x - c.points.x[i])).toBeLessThan(1e-14); expect(rel(q.y, c.points.y[i])).toBeLessThan(1e-14); });
  // the drawing puts them there: left to right as x grows, up as y grows, inside the frame
  const byX = [...pts].sort((a, b) => a.x - b.x), byY = [...pts].sort((a, b) => a.y - b.y);
  for (let i = 1; i < 22; i++) { expect(byX[i].cx).toBeGreaterThanOrEqual(byX[i - 1].cx); expect(byY[i].cy).toBeLessThanOrEqual(byY[i - 1].cy); }
  pts.forEach((q) => { expect(q.cx).toBeGreaterThanOrEqual(56); expect(q.cx).toBeLessThanOrEqual(504); expect(q.cy).toBeGreaterThanOrEqual(14); expect(q.cy).toBeLessThanOrEqual(342); });
  expect(await value(page, 'alb.xmax')).toBe(c.xlims[1]); expect(rel(await value(page, 'alb.ymin'), c.ylims[0])).toBeLessThan(1e-15); expect(rel(await value(page, 'alb.ymax'), c.ylims[1])).toBeLessThan(1e-15);
  await expect(page.locator('#pp-albatross polyline[data-contour]')).toHaveCount(6);
  expect(await page.locator('#pp-albatross polyline').evaluateAll((ps) => ps.map((p) => p.dataset.contour + p.dataset.side))).toEqual(['0.25right', '0.25left', '0.5right', '0.5left', '1right', '1left']);
  // Schweder-Spjotvoll
  expect(s).toBeTruthy();
  expect(await value(page, 'k')).toBe(22); expect(await value(page, 'bh.b')).toBe(s.bh.b); expect(await value(page, 'bh.a')).toBe(s.bh.a);
  expect(rel(await value(page, 'ls.b'), s.ls.b)).toBeLessThan(1e-13); expect(rel(await value(page, 'ls.a'), s.ls.a)).toBeLessThan(1e-13);
  expect(await page.locator('#pp-schweder circle').evaluateAll((cs) => cs.map((x) => Number(x.dataset.p)))).toEqual(s.p);
  await expect(page.locator('#pp-schweder line[data-line="bh"]')).toHaveCount(1); await expect(page.locator('#pp-schweder line[data-line="ls"]')).toHaveCount(1);
  await expect(page.locator('#pp-rcode')).toContainText('albatros(p, n, contours = list(type = "smd", contvals = c(0.25, 0.5, 1)), plotpars = list(yscale = "sqrt"))');
  await expect(page.locator('#pp-rcode')).toContainText('schweder(p, drawline = c("bh", "ls"), ls.control = list(frac = 0.5))');
  await expect(page.locator('#pp-albatross')).toHaveAttribute('role', 'img'); await expect(page.locator('#pp-alb-cap')).toContainText('22 studies; contours for');
});

test('a p-value of exactly 0: R stops, the page plots the other studies and says so', async ({ page }) => {
  const c = ref.albatross.find((x) => x.real && x.real.error && x.p.includes(0)); expect(c.real.error).toBe("'x' and 'y' lengths differ");
  await page.locator('#pp-data').fill('p n\n' + c.p.map((p, i) => `${p} ${c.n[i]}`).join('\n'));
  await run(page).click();
  await expect(page.locator('#pp-status')).toHaveText(`Calculated for ${c.p.length} studies.`);
  const expectN = c.p.filter((p, i) => p > 0 && p < 1 && c.n[i] >= 2).length;
  expect((await points(page)).length).toBe(expectN); expect(await value(page, 'alb.n')).toBe(expectN);
  await expect(page.locator('#pp-notes')).toContainText('metap::albatros() stops here'); await expect(page.locator('#pp-notes')).toContainText('not plotted');
});

test('other scales and contour types follow R; a changed input clears the result', async ({ page }) => {
  const c = alb('validity, corr contours, ylimit 1-200, classic'), free = alb('validity, corr contours, free limits');
  await page.locator('#pp-data').fill(free.p.map((p, i) => `${p} ${free.n[i]}`).join('\n'));           // no heading line: p then n
  await page.locator('#pp-type').selectOption('corr');
  await expect(page.locator('#pp-vals')).toHaveValue('0.25, 0.5, 0.8');
  await page.locator('#pp-vals').fill(free.contvals.join(' '));
  await run(page).click();
  await expect(page.locator('#pp-status')).toHaveText(`Calculated for ${free.p.length} studies.`);
  let pts = await points(page); pts.forEach((q, i) => { expect(Math.abs(q.x - free.points.x[i])).toBeLessThan(1e-14); expect(rel(q.y, free.points.y[i])).toBeLessThan(1e-14); });
  expect(rel(await value(page, 'alb.ymax'), free.ylims[1])).toBeLessThan(1e-15);
  for (const k of free.contours) expect(rel(await value(page, 'alb.contour.' + k.value), 1.959963984540054 ** 2 / Math.atanh(k.value) ** 2 + 3)).toBeLessThan(1e-12);
  await page.locator('#pp-yscale').selectOption('classic');
  await expect(page.locator('#pp-status')).toHaveText('Not calculated for the current input.'); await expect(page.locator('#pp-out')).toBeHidden(); await expect(page.locator('#pp-csv')).toBeDisabled();
  await run(page).click();
  pts = await points(page); const ok = c.validn.map((v, i) => i).filter((i) => c.validn[i] !== null);
  pts.forEach((q, i) => { expect(rel(q.y, c.points.y[ok[i]])).toBeLessThan(1e-14); });
  await page.locator('#pp-type').selectOption('none'); await expect(page.locator('#pp-vals')).toBeDisabled(); await run(page).click();
  await expect(page.locator('#pp-albatross polyline')).toHaveCount(0); await expect(page.locator('#pp-rcode')).not.toContainText('contours =');
  await page.locator('#pp-frac').fill(''); await expect(page.locator('#pp-out')).toBeHidden(); await run(page).click();
  await expect(page.locator('#pp-schweder line[data-line="ls"]')).toHaveCount(0); await expect(page.locator('#pp-body td[data-key="ls.b"]')).toHaveCount(0);
});

test('two-sided p-values with a direction, and p-values alone', async ({ page }) => {
  await page.locator('#pp-data').fill('p n sign\n0.05 100 +\n0.3 40 -\n0.001 400 +');
  await page.locator('#pp-sided').selectOption('two'); await page.locator('#pp-type').selectOption('smd'); await page.locator('#pp-vals').fill('0.1');
  await run(page).click();
  await expect(page.locator('#pp-status')).toHaveText('Calculated for 3 studies.');
  const pts = await points(page); expect(Math.abs(pts[0].x - Math.log10(20))).toBeLessThan(1e-15); expect(pts[1].x).toBeLessThan(0); expect(pts[2].x).toBe(3);
  expect(Math.round(await value(page, 'alb.contour.0.1'))).toBe(1539);                                   // Harrison et al. 2017, the worked number
  await expect(page.locator('#pp-rcode')).toContainText('p1 <- ifelse(sign > 0, p / 2, 1 - p / 2)');
  await page.locator('#pp-data').fill('p n\n0.05 100\n0.3 40'); await run(page).click();
  await expect(page.locator('#pp-status')).toContainText('two-sided p-values need a direction for every study');
  await page.locator('#pp-sided').selectOption('one'); await page.locator('#pp-data').fill('0.9\n0.5\n0.2\n0.01\n0.7\n0.6'); await run(page).click();
  await expect(page.locator('#pp-status')).toHaveText('Calculated for 6 studies.'); await expect(page.locator('#pp-notes')).toContainText('only the Schweder–Spjøtvoll plot is drawn');
  await expect(page.locator('#pp-albatross')).toBeHidden(); await expect(page.locator('#pp-schweder circle')).toHaveCount(6); await expect(page.locator('#pp-rcode')).not.toContainText('albatros(');
});

test('bad input is refused with a reason; the download is the plotted data; nothing else on the page changes', async ({ page }) => {
  const before = await page.locator('#main > section').nth(1).innerHTML(), comb = await page.locator('#alm-comb').innerHTML();
  const refuse = async (text, re) => { await page.locator('#pp-data').fill(text); await run(page).click(); await expect(page.locator('#pp-status')).toHaveText(re); await expect(page.locator('#pp-out')).toBeHidden(); await expect(page.locator('#pp-csv')).toBeDisabled(); };
  await refuse('p n\n0,05 100\n0,3 40', /^Not calculated: line 2 \("0,05 100"\) has a comma between digits/);
  await refuse('p n\n0.05 100\n1.3 40', /a p-value must be between 0 and 1/);
  await refuse('p n\n0.05 100\n0.3', /has 1 values, but 2 columns are expected \(p, n\)/);
  await refuse('p m\n0.05 100', /the heading "m" is not known/);
  await refuse('p n\n0.05 100', /enter at least two studies/);
  await refuse('p n\n0.05 1e2\n0.3 abc', /"abc" is not a plain number/);
  // the least-squares line cannot be fitted (R stops): the plots are drawn without it, with the reason
  await page.locator('#pp-data').fill('p n\n0.2 30\n0.4 40\n0.4 50\n0.4 60'); await run(page).click();
  await expect(page.locator('#pp-status')).toHaveText('Calculated for 4 studies.'); await expect(page.locator('#pp-notes')).toContainText('No least-squares line: no p-value lies strictly above the one at the cut (0.4). R stops here with "0 (non-NA) cases".');
  await expect(page.locator('#pp-schweder line[data-line="ls"]')).toHaveCount(0); await expect(page.locator('#pp-schweder line[data-line="bh"]')).toHaveCount(1); await expect(page.locator('#pp-rcode')).toContainText('drawline = c("bh"))');
  await page.locator('#pp-data').fill('p n\n0.05 100\n0.3 40\n0.6 30\n0.8 30'); await page.locator('#pp-vals').fill('0,25'); await run(page).click();
  await expect(page.locator('#pp-status')).toContainText('write decimal points');
  await page.locator('#pp-vals').fill('0.25, 0.5'); await page.locator('#pp-frac').fill('1.5'); await run(page).click(); await expect(page.locator('#pp-status')).toContainText('Not calculated');
  await page.locator('#pp-frac').fill('1'); await run(page).click(); await expect(page.locator('#pp-status')).toHaveText('Calculated for 4 studies.');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#pp-csv').click()]);
  expect(dl.suggestedFilename()).toBe('p-value-plots.csv');
  const csv = readFileSync(await dl.path(), 'utf8').trim().split('\n');
  expect(csv[0]).toBe('plot,item,p,n_or_rank,x,y'); expect(csv.filter((l) => l.startsWith('albatross,study ')).length).toBe(4); expect(csv.filter((l) => l.startsWith('schweder,p-value,')).length).toBe(4);
  expect(csv).toContain('schweder,lowest-slope line slope,,,,' + (await value(page, 'bh.b')));
  expect(await page.locator('#main > section').nth(1).innerHTML()).toBe(before); expect(await page.locator('#alm-comb').innerHTML()).toBe(comb);
  // the panel's inputs are not written to the page's saved state
  expect(await page.evaluate(() => Object.keys(localStorage).map((k) => localStorage.getItem(k)).join('|'))).not.toContain('0.05 100');
});

test('phone width: the panel does not widen the page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  // The page's own width depends on the fonts of the machine (390 px here, more with wider fonts),
  // so the panel is judged against the width before it draws, and no part of it may reach past that.
  const before = await page.evaluate(() => document.documentElement.scrollWidth);
  await run(page).click();
  await expect(page.locator('#pp-status')).toHaveText('Calculated for 22 studies.');
  const beyond = await page.evaluate((limit) => [...document.querySelectorAll('#alm-pplots, #alm-pplots *')]
    .filter((e) => !(e.closest('svg') && e.tagName.toLowerCase() !== 'svg'))
    .map((e) => [e.tagName.toLowerCase() + (e.id ? '#' + e.id : ''), Math.round(e.getBoundingClientRect().right)])
    .filter(([, right]) => right > limit + 1).map(([name, right]) => name + ' ends at ' + right), before);
  expect(beyond, 'parts of the panel beyond the page width of ' + before + ' px').toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(before + 1);
  const box = await page.locator('#pp-albatross').boundingBox(); expect(box.width).toBeLessThanOrEqual(390); expect(box.width).toBeGreaterThan(250);
});
