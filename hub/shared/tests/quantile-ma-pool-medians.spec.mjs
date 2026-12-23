import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Pooling medians" panel of the quantile-ma page: what a user sees equals R (metamedian 1.2.2;
// quantile-ma/validate/pool-medians-reference.json), results clear when an input changes, bad input is refused with a
// reason, and the quantile analysis above is untouched.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'quantile-ma', 'validate', 'pool-medians-reference.json'), 'utf8'));
const rel = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(b), 1e-300));
const textOf = (s) => { const cols = Object.keys(s).filter((k) => k !== 'id' && s[k].some((v) => v !== null)); return ['study, ' + cols.join(', '), ...s[cols[0]].map((_, i) => `S${i + 1}, ` + cols.map((c) => (s[c][i] === null ? 'NA' : s[c][i])).join(', '))].join('\n'); };
test.beforeEach(async ({ page }) => { await page.goto('/quantile-ma/index.html'); });
const run = (page) => page.getByRole('button', { name: 'Pool medians', exact: true });
const value = async (page, key) => Number(await page.locator(`#alm-poolmed td[data-key="${key}"]`).getAttribute('data-value'));

test('keyboard user: the package example gives metamedian\'s median of medians, weighted median and drawing', async ({ page }) => {
  const mm = ref.wrapper.find((w) => w.id === 'dat.ck (metamedian)' && w.method === 'mm'), wm = ref.wrapper.find((w) => w.id === 'dat.ck (metamedian)' && w.method === 'wm');
  await expect(page.locator('#pm-out')).toBeHidden(); await expect(page.locator('#pm-csv')).toBeDisabled();
  await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#pm-status')).toHaveText('Calculated for 17 studies.');
  expect(rel(await value(page, 'est'), mm.est)).toBeLessThan(1e-13); expect(rel(await value(page, 'lb'), mm.lb)).toBeLessThan(1e-13); expect(rel(await value(page, 'ub'), mm.ub)).toBeLessThan(1e-13);
  await expect(page.locator('#pm-cap')).toHaveText('Median of medians, 17 studies (difference between two groups)');
  const set = ref.sets.find((s) => s.id === 'dat.ck (metamedian)');
  const pts = await page.locator('#pm-svg circle[data-study]').evaluateAll((cs) => cs.map((c) => ({ i: Number(c.dataset.study), x: Number(c.dataset.x), cx: Number(c.getAttribute('cx')), cy: Number(c.getAttribute('cy')) })));
  expect(pts.length).toBe(17); pts.forEach((p) => expect(rel(p.x, set.yi[p.i - 1])).toBeLessThan(1e-13));
  for (let i = 1; i < pts.length; i++) { expect(pts[i].cx).toBeGreaterThanOrEqual(pts[i - 1].cx); expect(pts[i].cy).toBeGreaterThan(pts[i - 1].cy); }      // sorted, left to right going down
  expect(Number(await page.locator('#pm-svg line[data-line="pooled"]').getAttribute('data-value'))).toBe(await value(page, 'est'));
  await expect(page.locator('#pm-svg')).toHaveAttribute('role', 'img'); await expect(page.locator('#pm-notes')).toContainText('their mean is used in its place');
  await expect(page.locator('#pm-rcode')).toContainText('metamedian(dat, median_method = "mm", norm.approx = TRUE, coverage.prob = 0.95)');
  await page.locator('#pm-method').selectOption('wm');
  await expect(page.locator('#pm-status')).toHaveText('Not calculated for the current input.'); await expect(page.locator('#pm-out')).toBeHidden(); await expect(page.locator('#pm-csv')).toBeDisabled();
  await run(page).click();
  expect(rel(await value(page, 'est'), wm.est)).toBeLessThan(1e-13); expect(rel(await value(page, 'lb'), wm.lb)).toBeLessThan(1e-13); expect(rel(await value(page, 'ub'), wm.ub)).toBeLessThan(1e-13);
});

test('exact interval: the sign-test interval and metamedian continuous-distribution benchmarks', async ({ page }) => {
  const set = ref.sets.find((s) => s.id === 'simulated, k = 9'), p = ref.pool.find((x) => x.id === set.id && !x.weighted && !x['norm.approx'] && x['coverage.prob'] === 0.95);
  await page.locator('#pm-data').fill('study, med\n' + set.yi.map((y, i) => `S${i + 1}, ${y}`).join('\n')); await page.locator('#pm-interval').selectOption('exact'); await run(page).click();
  expect(await value(page, 'lb')).toBe(p.own.lb); expect(await value(page, 'ub')).toBe(p.own.ub); expect(Math.abs(await value(page, 'coverage') - p.own.coverage)).toBeLessThan(1e-14);
  expect(await value(page, 'r.ub')).toBe(p.ub); expect(Math.abs(await value(page, 'r.coverage') - p.own['r.coverage'])).toBeLessThan(1e-14);
  expect(p.ub).toBeLessThan(p.own.ub); expect(p.own['r.coverage']).toBeLessThan(0.95); expect(p['cov.level']).toBeGreaterThan(0.95);
  await expect(page.locator('#pm-notes')).toContainText('its benchmark coverage is 89.06%, not the 96.09% it reports');
  await expect(page.locator('#pm-notes')).toContainText('independent study values from a common continuous distribution');
  await expect(page.locator('#pm-notes')).toContainText('With ties or a discrete population, actual coverage can differ');
  // weighted: R's values, and the page says its coverage is not known
  const w = ref.pool.find((x) => x.id === set.id && x.weighted && !x['norm.approx'] && x['coverage.prob'] === 0.95);
  await page.locator('#pm-data').fill('study, med, n\n' + set.yi.map((y, i) => `S${i + 1}, ${y}, ${set.wi[i]}`).join('\n')); await page.locator('#pm-method').selectOption('wm'); await run(page).click();
  expect(rel(await value(page, 'lb'), w.lb)).toBeLessThan(1e-13); expect(rel(await value(page, 'ub'), w.ub)).toBeLessThan(1e-13); await expect(page.locator('#alm-poolmed td[data-key="coverage"]')).toHaveText('not known (see the note)');
  // too few studies for the level
  await page.locator('#pm-method').selectOption('mm'); await page.locator('#pm-data').fill('study, med\nA, 1\nB, 2\nC, 3\nD, 4'); await run(page).click();
  await expect(page.locator('#pm-status')).toContainText('the highest possible coverage is 0.875'); await expect(page.locator('#pm-out')).toBeHidden();
});

test('confidence distributions and survival medians follow R', async ({ page }) => {
  const cs = ref.cdsets.find((s) => s.id === 'mixed C1, C3, C4, C5, k = 8') || ref.cdsets.find((s) => /^mixed/.test(s.id));
  const re = ref.cd.find((c) => c.id === cs.id && c.method === 'RE' && c.level === 0.95), fe = ref.cd.find((c) => c.id === cs.id && c.method === 'FE' && c.level === 0.9);
  await page.locator('#pm-method').selectOption('cd'); await expect(page.locator('#pm-cdmodel-wrap')).toBeVisible(); await expect(page.locator('#pm-interval-wrap')).toBeHidden();
  await page.locator('#pm-data').fill(textOf(cs)); await run(page).click();
  expect(rel(await value(page, 'est'), re.est)).toBeLessThan(1e-12); expect(rel(await value(page, 'lb'), re.lb)).toBeLessThan(1e-12); expect(rel(await value(page, 'ub'), re.ub)).toBeLessThan(1e-12);
  expect(rel(await value(page, 'se'), Math.sqrt(re.var))).toBeLessThan(1e-12); expect(rel(await value(page, 'tausq'), re.tausq)).toBeLessThan(1e-10);
  await page.locator('#pm-cdmodel').selectOption('FE'); await page.locator('#pm-level').fill('0.9'); await expect(page.locator('#pm-out')).toBeHidden(); await run(page).click();
  expect(rel(await value(page, 'est'), fe.est)).toBeLessThan(1e-12); expect(rel(await value(page, 'lb'), fe.lb)).toBeLessThan(1e-12); expect(rel(await value(page, 'ub'), fe.ub)).toBeLessThan(1e-12);
  await expect(page.locator('#pm-rcode')).toContainText('median_method = "cd", cd_method = "FE", coverage.prob = 0.9');
  // survival medians
  const ss = ref.survivalsets.find((s) => s.id === 'dat.lung'), rr = ref.survival.find((c) => c.id === 'dat.lung' && c.estimand === 'ratio_median' && c.method === 'REML'), dd = ref.survival.find((c) => c.id === 'dat.lung' && c.estimand === 'difference_median' && c.method === 'DL');
  await page.locator('#pm-method').selectOption('wald'); await page.locator('#pm-level').fill('0.95'); await page.locator('#pm-data').fill(textOf(ss)); await page.locator('#pm-estimand').selectOption('ratio_median'); await run(page).click();
  await expect(page.locator('#pm-status')).toHaveText('Calculated for 30 studies.');
  expect(rel(await value(page, 'est'), rr.est)).toBeLessThan(1e-9); expect(rel(await value(page, 'se'), rr.se)).toBeLessThan(1e-9); expect(rel(await value(page, 'tau2'), rr.tau2)).toBeLessThan(1e-6); expect(rel(await value(page, 'ratio'), Math.exp(rr.est))).toBeLessThan(1e-9);
  await page.locator('#pm-out details').first().evaluate((d) => { d.open = true; });
  const sei = await page.locator('#pm-sbody td:nth-child(3)').evaluateAll((tds) => tds.map((t) => Number(t.dataset.value))); expect(sei.length).toBe(30); sei.forEach((s, i) => expect(rel(s, rr.sei[i])).toBeLessThan(1e-13));
  await page.locator('#pm-estimand').selectOption('difference_median'); await page.locator('#pm-tau').selectOption('DL'); await run(page).click();
  expect(rel(await value(page, 'est'), dd.est)).toBeLessThan(1e-10); expect(rel(await value(page, 'lb'), dd.lb)).toBeLessThan(1e-10); expect(rel(await value(page, 'tau2'), dd.tau2)).toBeLessThan(1e-9);
  await expect(page.locator('#pm-rcode')).toContainText('metamedian_survival(dat, estimand = "difference_median", method = "DL")');
});

test('bad input is refused with a reason and nothing stale stays on screen; examples load per method', async ({ page }) => {
  await run(page).click(); await expect(page.locator('#pm-out')).toBeVisible();
  const good = await page.locator('#pm-data').inputValue();
  for (const [txt, msg] of [['study; med\nA; 1,5\nB; 2', 'comma between digits'], ['study, median\nA, 1', 'is not a column this panel knows'], ['study, med\nA, x\nB, 2', 'is not a plain number'], ['study, med, n\nA, 1, 10\nB, NA, 20', 'Row 2 (B) has no median'], ['', 'heading line']]) {
    await page.locator('#pm-data').fill(txt); await run(page).click();
    await expect(page.locator('#pm-status')).toContainText('Not calculated'); await expect(page.locator('#pm-status')).toContainText(msg); await expect(page.locator('#pm-out')).toBeHidden(); await expect(page.locator('#pm-csv')).toBeDisabled();
  }
  await page.locator('#pm-data').fill(good); await page.locator('#pm-level').fill('0,95'); await run(page).click(); await expect(page.locator('#pm-status')).toContainText('decimal point');
  await page.locator('#pm-level').fill('95'); await run(page).click(); await expect(page.locator('#pm-status')).toContainText('above 0 and below 1');
  await page.locator('#pm-level').fill('0.95'); await page.locator('#pm-method').selectOption('wm'); await page.locator('#pm-data').fill('study, med\nA, 1\nB, 2'); await run(page).click(); await expect(page.locator('#pm-status')).toContainText('no sample size to weight by');
  for (const [m, first] of [['cd', ref.examples.quartiles.text], ['wald', ref.examples.survival.text], ['mm', ref.examples.twoGroups.text]]) {
    await page.locator('#pm-method').selectOption(m); await page.getByRole('button', { name: 'Load the example for this method' }).click();
    expect(await page.locator('#pm-data').inputValue()).toBe(first); await expect(page.locator('#pm-status')).toHaveText('Example loaded. Not calculated.'); await run(page).click(); await expect(page.locator('#pm-out')).toBeVisible();
  }
});

test('CSV download, and the quantile analysis above is untouched', async ({ page }) => {
  await page.getByRole('button', { name: 'Load example', exact: true }).click(); await page.getByRole('button', { name: 'Analyse', exact: true }).click();
  const before = await page.locator('#result').textContent(), data = await page.locator('#f-data').inputValue();
  await run(page).click(); await expect(page.locator('#pm-out')).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download pooled medians (CSV)' }).click()]);
  expect(dl.suggestedFilename()).toBe('pooled-medians.csv');
  const csv = readFileSync(await dl.path(), 'utf8'); expect(csv.startsWith('section,item,value,weight_or_variance,note\n')).toBe(true);
  expect(csv).toContain('result,"pooled estimate",' + (await page.locator('#alm-poolmed td[data-key="est"]').getAttribute('data-value'))); expect(csv.split('\n').filter((l) => l.startsWith('study,')).length).toBe(17);
  expect(await page.locator('#result').textContent()).toBe(before); expect(await page.locator('#f-data').inputValue()).toBe(data);
});

test('narrow screen: the panel does not widen the page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  // The page's own width at this viewport depends on the machine's fonts (390 px in Chromium here,
  // 398 px on the CI WebKit runner), so the panel is judged against the same page loaded with the
  // panel's script held back: it may not add to that width, and no part of it may reach past it.
  await page.route('**/quantile-ma/pool-medians.js', (route) => route.abort());
  await page.goto('/quantile-ma/index.html'); await page.waitForLoadState('load');
  expect(await page.locator('#pm-run').count()).toBe(0);
  const limit = Math.max(390, await page.evaluate(() => document.documentElement.scrollWidth));
  await page.unroute('**/quantile-ma/pool-medians.js');
  await page.goto('/quantile-ma/index.html'); await page.waitForSelector('#pm-run');
  // Everything on the page that reaches past the limit: elements anywhere (the panel can widen a part of the page
  // outside it) and the lines of text of the panel (text can run past a box without the box growing).
  const beyond = () => page.evaluate((lim) => {
    const name = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : '');
    const out = [...document.querySelectorAll('body, body *')]
      .filter((e) => !(e.closest('svg') && e.tagName.toLowerCase() !== 'svg') && e.getClientRects().length > 0)
      .map((e) => [name(e), Math.round(e.getBoundingClientRect().right)])
      .filter(([, right]) => right > lim + 1).map(([n, right]) => n + ' ends at ' + right);
    const walker = document.createTreeWalker(document.querySelector('#alm-poolmed') || document.body, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      if (!t.nodeValue.trim() || (t.parentElement.closest('svg'))) continue;
      const r = document.createRange(); r.selectNodeContents(t);
      const right = Math.round(Math.max(0, ...[...r.getClientRects()].map((q) => q.right)));
      if (right > lim + 1) out.push('text "' + t.nodeValue.trim().slice(0, 40) + '" in ' + name(t.parentElement) + ' ends at ' + right);
    }
    return out;
  }, limit);
  // names the boxes whose content runs past their own width without scrolling (what makes the page scrollable)
  const spill = () => page.evaluate(() => [...document.querySelectorAll('html, body, body *')]
    .filter((e) => e.scrollWidth > e.clientWidth + 1 && !/auto|scroll|hidden|clip/.test(getComputedStyle(e).overflowX) && e.getClientRects().length > 0)
    .slice(0, 8).map((e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + ' content ' + e.scrollWidth + ' in box ' + e.clientWidth));
  const pageWidth = async (label) => expect(await page.evaluate(() => document.documentElement.scrollWidth), label + '; boxes whose content spills: ' + JSON.stringify(await spill())).toBeLessThanOrEqual(limit);
  expect(await beyond(), 'parts of the panel beyond ' + limit + ' px before a run').toEqual([]);
  await pageWidth('before a run');
  for (const m of ['mm', 'cd', 'wald']) { await page.locator('#pm-method').selectOption(m); await page.getByRole('button', { name: 'Load the example for this method' }).click(); await run(page).click(); await expect(page.locator('#pm-out')).toBeVisible();
    expect(await beyond(), 'parts of the panel beyond ' + limit + ' px, method ' + m).toEqual([]);
    await pageWidth('method ' + m); }
  // (the page's own analysis already makes the page 459 px wide at this width on main; not changed here)
});
