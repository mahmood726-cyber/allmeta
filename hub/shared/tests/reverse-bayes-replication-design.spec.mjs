import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Design of a replication study" panel of the reverse-bayes page: what a user sees equals R (ReplicationSuccess
// 1.3.3 and independent roots; reverse-bayes/validate/replication-design-reference.json), results clear when an input
// changes, bad input is refused with a reason, and the analysis of credibility above is untouched.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'reverse-bayes', 'validate', 'replication-design-reference.json'), 'utf8'));
const table = (name) => ref[name].map((r) => Object.fromEntries(ref[name + '.columns'].map((c, i) => [c, r[i]])));
const find = (name, q) => table(name).find((r) => Object.entries(q).every(([k, v]) => r[k] === v));
const rel = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(b), 1e-300));
test.beforeEach(async ({ page }) => { await page.goto('/reverse-bayes/index.html'); });
const run = (page) => page.getByRole('button', { name: 'Calculate sample size', exact: true });
const value = async (page, key) => Number(await page.locator(`#alm-repldesign td[data-key="${key}"]`).getAttribute('data-value'));
const fill = async (page, r) => {
  await page.locator('#rd-zo').fill(String(r.zo)); if (r.power !== undefined) await page.locator('#rd-power').fill(String(r.power)); await page.locator('#rd-level').fill(String(r.level));
  await page.locator('#rd-alt').selectOption(r.alternative); await page.locator('#rd-prior').selectOption(r.designPrior); await page.locator('#rd-shrink').fill(String(r.shrinkage)); await page.locator('#rd-h').fill(String(r.h));
  if (r.type && r.type !== 'significance') await page.locator('#rd-type').selectOption(r.type);
};

test('keyboard user: default design gives R\'s relative sample sizes, the power at them and the drawing', async ({ page }) => {
  const q = { zo: 2.5, power: 0.8, level: 0.025, alternative: 'one.sided', designPrior: 'conditional', shrinkage: 0, h: 0 };
  const s = find('significance', q), g = find('success', { type: 'golden', ...q });
  await expect(page.locator('#rd-out')).toBeHidden(); await expect(page.locator('#rd-csv')).toBeDisabled();
  await page.locator('#rd-n').fill('120'); await run(page).focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#rd-status')).toHaveText('Calculated for z = 2.5, power 80.0%.');
  expect(rel(await value(page, 'sig.c'), s['r.c'])).toBeLessThan(1e-12); expect(rel(await value(page, 'rs.c'), g['r.c'])).toBeLessThan(1e-11);
  expect(Math.abs(await value(page, 'sig.power') - 0.8)).toBeLessThan(1e-13); expect(Math.abs(await value(page, 'rs.power') - 0.8)).toBeLessThan(1e-13);
  expect(await value(page, 'sig.n')).toBe(Math.ceil(s['r.c'] * 120)); expect(await value(page, 'rs.n')).toBe(Math.ceil(g['r.c'] * 120));
  await expect(page.locator('#alm-repldesign td[data-key="sig.r"]')).toHaveText('same value'); await expect(page.locator('#alm-repldesign td[data-key="rs.r"]')).toHaveText('same value');
  // planned size c = 1: power and smallest relative effect as R's functions
  const p1 = find('power', { type: 'golden', zo: 3, c: 1, level: 0.025, alternative: 'one.sided', designPrior: 'conditional' });
  await page.locator('#rd-zo').fill('3'); await expect(page.locator('#rd-out')).toBeHidden(); await run(page).click();
  expect(Math.abs(await value(page, 'planned.powerRS') - p1['r.power'])).toBeLessThan(1e-13); expect(rel(await value(page, 'planned.dRS'), p1['r.effect'])).toBeLessThan(1e-13); expect(rel(await value(page, 'planned.level'), p1['r.level'])).toBeLessThan(1e-13);
  const ps = find('power', { type: 'significance', zo: 3, c: 1, level: 0.025, alternative: 'one.sided', designPrior: 'conditional' });
  expect(Math.abs(await value(page, 'planned.powerSig') - ps['r.power'])).toBeLessThan(1e-13); expect(rel(await value(page, 'planned.dSig'), ps['r.effect'])).toBeLessThan(1e-13);
  // the drawing: two curves that rise, a target line, two marks at the sizes in the table
  await expect(page.locator('#rd-svg')).toHaveAttribute('role', 'img'); await expect(page.locator('#rd-svg polyline[data-curve]')).toHaveCount(2);
  const marks = await page.locator('#rd-svg circle[data-mark]').evaluateAll((cs) => cs.map((c) => ({ m: c.dataset.mark, c: Number(c.dataset.c), p: Number(c.dataset.power), cx: Number(c.getAttribute('cx')), cy: Number(c.getAttribute('cy')) })));
  expect(marks.map((m) => m.m)).toEqual(['significance', 'success']); expect(marks[0].c).toBe(await value(page, 'sig.c')); expect(marks[1].c).toBe(await value(page, 'rs.c'));
  const ty = Number(await page.locator('#rd-svg line[data-line="target"]').getAttribute('y1')); marks.forEach((m) => expect(Math.abs(m.cy - ty)).toBeLessThan(0.02));
  const ys = await page.locator('#rd-svg polyline[data-curve="significance"]').evaluate((p) => p.getAttribute('points').split(' ').map((t) => Number(t.split(',')[1])));
  expect(ys.length).toBeGreaterThan(50); for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeLessThanOrEqual(ys[i - 1] + 1e-9);            // power rises with c (y falls)
  await expect(page.locator('#rd-rcode')).toContainText('sampleSizeReplicationSuccess(zo = zo, power = 0.8, level = 0.025, alternative = "one.sided", designPrior = "conditional", shrinkage = 0, h = 0, type = "golden")');
});

test('design priors, shrinkage, heterogeneity, two-sided level and the nominal threshold follow R; a changed input clears the result', async ({ page }) => {
  const q = { zo: 4, power: 0.8, level: 0.05, alternative: 'two.sided', designPrior: 'predictive', shrinkage: 0.25, h: 0.5 };
  const s = find('significance', q), g = find('success', { type: 'nominal', ...q });
  await fill(page, { ...q, type: 'nominal' }); await run(page).click();
  expect(rel(await value(page, 'sig.c'), s['r.c'])).toBeLessThan(1e-11); expect(rel(await value(page, 'rs.c'), g['r.c'])).toBeLessThan(1e-10);
  await page.locator('#rd-prior').selectOption('EB');
  await expect(page.locator('#rd-status')).toHaveText('Not calculated for the current input.'); await expect(page.locator('#rd-out')).toBeHidden(); await expect(page.locator('#rd-csv')).toBeDisabled();
  await run(page).click();
  const e = find('success', { type: 'nominal', ...q, designPrior: 'EB', shrinkage: 0 });
  if (e['own.c'] === null) await expect(page.locator('#alm-repldesign td[data-key="rs.c"]')).toContainText('not reachable'); else expect(rel(await value(page, 'rs.c'), e['own.c'])).toBeLessThan(1e-10);
  // a target that cannot be reached: said so, with the largest power
  const u = table('success').find((r) => r.type === 'golden' && r['own.c'] === null && r['own.max'] > 0.2 && r.designPrior === 'predictive' && r.alternative === 'one.sided');
  await fill(page, u); await run(page).click();
  await expect(page.locator('#alm-repldesign td[data-key="rs.c"]')).toContainText('not reachable (largest power'); await expect(page.locator('#alm-repldesign td[data-key="rs.r"]')).toContainText('NaN');
  await expect(page.locator('#rd-notes')).toContainText('does not reach');
});

test('where R is wrong the page shows the size that gives the power and says what R returns', async ({ page }) => {
  // power exactly 0.5: R returns NaN here
  const n = table('success').find((r) => r.power === 0.5 && r['r.c'] === null && r['own.c'] !== null && r.type === 'golden');
  await fill(page, n); await run(page).click();
  expect(rel(await value(page, 'rs.c'), n['own.c'])).toBeLessThan(1e-10); expect(Math.abs(await value(page, 'rs.power') - 0.5)).toBeLessThan(1e-13);
  await expect(page.locator('#alm-repldesign td[data-key="rs.r"]')).toContainText('NaN'); await expect(page.locator('#rd-notes')).toContainText('exactly 0.5');
  // controlled threshold with heterogeneity: R returns the size for h = 0
  const c = find('controlled', { zo: 2.5, power: 0.9, level: 0.025, alternative: 'one.sided', designPrior: 'predictive', shrinkage: 0.25, h: 0.5 });
  expect(c['r.c']).toBeLessThan(13); expect(c['own.c']).toBeGreaterThan(900);
  await fill(page, c); await run(page).click();
  await expect(page.locator('#rd-status')).toContainText('Calculated', { timeout: 20000 });
  expect(rel(await value(page, 'rs.c'), c['own.c'])).toBeLessThan(1e-9); expect(Math.abs(await value(page, 'rs.power') - 0.9)).toBeLessThan(1e-12);
  expect(rel(await value(page, 'rs.r'), c['r.c'])).toBeLessThan(2e-3);
  await expect(page.locator('#rd-notes')).toContainText('without the heterogeneity h'); await expect(page.locator('#rd-notes')).toContainText('82.2%');
  await expect(page.locator('#rd-rcode')).toContainText('type = "controlled"');
});

test('bad input is refused with a reason and nothing stale stays on screen', async ({ page }) => {
  await run(page).click(); await expect(page.locator('#rd-out')).toBeVisible();
  for (const [id, bad, msg] of [['#rd-power', '0,8', 'decimal point'], ['#rd-power', '1.2', 'above 0 and below 1'], ['#rd-power', '0.01', 'larger than the level'], ['#rd-zo', 'abc', 'not a plain number'], ['#rd-zo', '', 'is empty'],
    ['#rd-zo', '0', 'no effect estimate'], ['#rd-level', '0', 'between 0 and 1'], ['#rd-shrink', '1', 'below 1'], ['#rd-h', '-1', '0 or more'], ['#rd-c', '0', 'positive number'], ['#rd-n', '-3', 'positive number']]) {
    const before = await page.locator(id).inputValue();
    await page.locator(id).fill(bad); await run(page).click();
    await expect(page.locator('#rd-status')).toContainText('Not calculated'); await expect(page.locator('#rd-status')).toContainText(msg); await expect(page.locator('#rd-out')).toBeHidden(); await expect(page.locator('#rd-csv')).toBeDisabled();
    await page.locator(id).fill(before);
  }
  await run(page).click(); await expect(page.locator('#rd-out')).toBeVisible();
});

test('z from the estimate above, CSV download, narrow screen, and the analysis of credibility is untouched', async ({ page }) => {
  const verdict = await page.locator('#verdict').textContent(), rz = await page.locator('#rz').textContent();
  await page.getByRole('button', { name: 'Use z of the estimate at the top of the page' }).click();
  // OR 1.60 (1.15 to 2.23): z = log(1.6) / ((log 2.23 - log 1.15) / (2 * 1.959964))
  const z = Math.log(1.6) / ((Math.log(2.23) - Math.log(1.15)) / (2 * 1.959963984540054));
  expect(rel(Number(await page.locator('#rd-zo').inputValue()), z)).toBeLessThan(1e-5); await expect(page.locator('#rd-status')).toContainText('Not calculated');
  await run(page).click(); await expect(page.locator('#rd-out')).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download design results (CSV)' }).click()]);
  expect(dl.suggestedFilename()).toBe('replication-design.csv');
  const csv = readFileSync(await dl.path(), 'utf8'); expect(csv.startsWith('section,item,value\n')).toBe(true);
  expect(csv).toContain('significance,"relative sample size c",' + (await page.locator('#alm-repldesign td[data-key="sig.c"]').getAttribute('data-value')));
  expect(await page.locator('#verdict').textContent()).toBe(verdict); expect(await page.locator('#rz').textContent()).toBe(rz);
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
