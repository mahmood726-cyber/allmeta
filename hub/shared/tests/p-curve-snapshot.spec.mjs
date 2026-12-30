import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
// The "Snapshot hybrid" panel of the p-curve page (puniform::snapshot, snapshot_naive, req_ni_r): what a user sees
// equals R (p-curve/validate/snapshot-reference.json), results clear when an input changes, refusals are said in
// words, R's two faults in req_ni_r are named, and the panels above are untouched.
const ref = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'p-curve', 'validate', 'snapshot-reference.json'), 'utf8'));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const snap = (measure, o, r, alpha = 0.05) => ref.snap.find((c) => c.measure === measure && same(c.o, o) && same(c.r, r) && c.alpha === alpha);
const req = (measure, o, des = 0.75, pow = 0.8, alpha = 0.05) => ref.req.find((c) => c.measure === measure && same(c.o, o) && c.alpha === alpha && c.desPprob === des && c.desPow === pow);
const exact = (measure, o, column, des = 0.75, pow = 0.8, alpha = 0.05) => [0, 1, 2, 3].map((i) => ref.exact.find((c) => c.measure === measure && (column === 'without' || same(c.o, o)) && c.column === column && c.i === i && c.desPprob === des && c.desPow === pow && (column === 'without' || c.alpha === alpha)));
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* ignore */ } });
  await page.goto('/p-curve/index.html');
  await expect(page.locator('#snap-run')).toBeVisible();
});
const fill = async (page, values) => { for (const [id, v] of Object.entries(values)) await page.locator('#' + id).fill(String(v)); };
const column = async (page, body, key, attr = 'data-value') => page.locator(`#${body} td[data-key="${key}"]`).evaluateAll((tds, a) => tds.map((td) => (a === 'text' ? td.textContent : td.getAttribute(a))), attr);
const LABEL = ['0', 'S', 'M', 'L'];

test('keyboard user enters a correlation pair: probabilities and sample sizes equal R; R code and CSV are offered; other panels untouched', async ({ page }) => {
  await expect(page.locator('#snap-status')).toHaveText('Not calculated.');
  await expect(page.locator('#snap-csv')).toBeDisabled();
  const hybBefore = await page.locator('#hyb-status').textContent(), pcurveBefore = await page.locator('#tests-body').innerHTML();
  await fill(page, { 'snap-o-r': 0.243, 'snap-o-n': 182, 'snap-r-r': 0.275, 'snap-r-n': 1200 });
  await page.locator('#snap-run').focus(); await page.keyboard.press('Enter');
  const c = snap('COR', [0.243, 182], [0.275, 1200]);
  await expect(page.locator('#snap-status')).toContainText('Snapshot calculated. Most probable true effect: medium');
  const p = (await column(page, 'snap-body', 'p')).map(Number), naive = (await column(page, 'snap-body', 'naive')).map(Number);
  for (let i = 0; i < 4; i++) { expect(Math.abs(p[i] - c.p[i])).toBeLessThan(1e-11); expect(Math.abs(naive[i] - c.naive[i])).toBeLessThan(1e-11); }
  await expect(page.locator('#snap-body tr[data-row="M"] td[data-key="p"]')).toHaveText('> 0.9999');
  await expect(page.locator('#snap-rcall')).toContainText('snapshot(ri = c(0.243, 0.275), ni = c(182, 1200), alpha = 0.05)');
  await expect(page.locator('#snap-notes-wrap')).toBeHidden();
  // sample size for a planned replication
  await page.locator('#snap-req-run').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#snap-req-status')).toHaveText('Sample sizes calculated for a probability above 0.75 with power 0.8.');
  const q = req('COR', [0.243, 182]), xw = exact('COR', [0.243, 182], 'withOriginal'), xn = exact('COR', null, 'without');
  expect(await column(page, 'snap-req-body', 'r-with', 'text')).toEqual(q.withOriginal);
  expect(await column(page, 'snap-req-body', 'r-without', 'text')).toEqual(q.without);
  expect(await column(page, 'snap-req-body', 'exact-with', 'text')).toEqual(xw.map((e) => e.text));
  expect(await column(page, 'snap-req-body', 'exact-without', 'text')).toEqual(xn.map((e) => e.text));
  const powers = (await column(page, 'snap-req-body', 'power')).map(Number);
  for (let i = 0; i < 4; i++) { expect(Math.abs(powers[2 * i] - xw[i].power[9])).toBeLessThan(1e-10); expect(Math.abs(powers[2 * i + 1] - xn[i].power[9])).toBeLessThan(1e-10); }
  await expect(page.locator('#snap-req-rcall')).toContainText('req_ni_r(ri.o = 0.243, ni.o = 182, alpha = 0.05, des.pprob = 0.75, des.pow = 0.8)');
  await expect(page.locator('#snap-csv')).toBeEnabled();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#snap-csv').click()]);
  expect(dl.suggestedFilename()).toBe('snapshot-hybrid.csv');
  const csv = readFileSync(await dl.path(), 'utf8');
  expect(csv).toContain('hypothesis,true_effect,posterior_snapshot,posterior_naive'); expect(csv).toContain('n_with_original_R'); expect(csv).toContain(`0,${q.withOriginal[0]},`);
  expect(await page.locator('#hyb-status').textContent()).toBe(hybBefore);
  expect(await page.locator('#tests-body').innerHTML()).toBe(pcurveBefore);
});

test('two groups: the right fields appear, results equal R, results clear when an input changes, and bad input is refused in words', async ({ page }) => {
  await expect(page.locator('#snap-o-m1')).toBeHidden();
  await page.locator('#snap-measure').selectOption('MD');
  await expect(page.locator('#snap-o-m1')).toBeVisible(); await expect(page.locator('#snap-o-r')).toBeHidden(); await expect(page.locator('#snap-o-t')).toBeHidden();
  const o = [10.5, 8.2, 4.1, 3.9, 30, 30], r = [10.1, 9.8, 4, 4, 200, 200], ids = ['m1', 'm2', 'sd1', 'sd2', 'n1', 'n2'];
  await fill(page, Object.fromEntries(ids.flatMap((k, i) => [['snap-o-' + k, o[i]], ['snap-r-' + k, r[i]]])));
  await page.locator('#snap-run').click();
  const c = snap('MD', o, r);
  const p = (await column(page, 'snap-body', 'p')).map(Number);
  for (let i = 0; i < 4; i++) expect(Math.abs(p[i] - c.p[i])).toBeLessThan(1e-11);
  await expect(page.locator('#snap-es-head')).toHaveText('Effect (Hedges g)');
  await page.locator('#snap-req-run').click();
  const q = req('MD', o);
  expect(await column(page, 'snap-req-body', 'r-with', 'text')).toEqual(q.withOriginal);
  expect(await column(page, 'snap-req-body', 'exact-with', 'text')).toEqual(exact('MD', o, 'withOriginal').map((e) => e.text));
  // an input changes: both results go
  await page.locator('#snap-alpha').fill('0.01');
  await expect(page.locator('#snap-out')).toBeHidden(); await expect(page.locator('#snap-req-out')).toBeHidden();
  await expect(page.locator('#snap-status')).toHaveText('Inputs changed: press Calculate probabilities.');
  await expect(page.locator('#snap-req-status')).toHaveText('Inputs changed: press Calculate sample size.');
  await expect(page.locator('#snap-csv')).toBeDisabled();
  // t values
  await page.locator('#snap-measure').selectOption('MDT');
  await fill(page, { 'snap-alpha': 0.05, 'snap-o-t': 2.211, 'snap-o-tn1': 30, 'snap-o-tn2': 30, 'snap-r-t': 0.5, 'snap-r-tn1': 150, 'snap-r-tn2': 150 });
  await page.locator('#snap-run').click();
  const ct = snap('MDT', [2.211, 30, 30], [0.5, 150, 150]), pt = (await column(page, 'snap-body', 'p')).map(Number);
  for (let i = 0; i < 4; i++) expect(Math.abs(pt[i] - ct.p[i])).toBeLessThan(1e-11);
  // refusals
  await page.locator('#snap-o-t').fill('2,2');
  await page.locator('#snap-run').click();
  await expect(page.locator('#snap-status')).toContainText('looks like a decimal comma'); await expect(page.locator('#snap-out')).toBeHidden();
  await page.locator('#snap-o-t').fill('2.2'); await page.locator('#snap-o-tn1').fill('1');
  await page.locator('#snap-req-run').click();
  await expect(page.locator('#snap-req-status')).toContainText('each group needs a whole number of at least 2');
  await page.locator('#snap-o-tn1').fill('30'); await page.locator('#snap-pow').fill('1.5');
  await page.locator('#snap-req-run').click();
  await expect(page.locator('#snap-req-status')).toContainText('must be between 0 and 1');
});

test('the faults of req_ni_r are named: a search that never ends in R, "> 100,000" for a size below 4, and a non-significant original', async ({ page }) => {
  // R's bisection does not end for this input (recorded under a time limit in the reference)
  const stuck = ref.req.find((c) => c.timeLimitHit);
  expect(stuck.measure).toBe('MDT');
  await page.locator('#snap-measure').selectOption('MDT');
  await fill(page, { 'snap-o-t': stuck.o[0], 'snap-o-tn1': stuck.o[1], 'snap-o-tn2': stuck.o[2], 'snap-alpha': stuck.alpha, 'snap-pprob': stuck.desPprob, 'snap-pow': stuck.desPow });
  await page.locator('#snap-req-run').click();
  await expect(page.locator('#snap-req-notes')).toContainText('search would not finish');
  const i = stuck.f4with.indexOf(0);
  await expect(page.locator(`#snap-req-body tr[data-row="${LABEL[i]}"] td[data-key="r-with"]`)).toHaveText('no answer');
  await expect(page.locator(`#snap-req-body tr[data-row="${LABEL[i]}"] td[data-key="exact-with"]`)).toContainText(exact('MDT', stuck.o, 'withOriginal', stuck.desPprob, stuck.desPow, stuck.alpha)[i].text);
  await page.locator('#snap-measure').selectOption('COR');
  // the target is reached at the smallest sample size, R prints "> 100,000" in its second column
  await fill(page, { 'snap-o-r': 0.243, 'snap-o-n': 182, 'snap-alpha': 0.05, 'snap-pprob': 0.25, 'snap-pow': 0.5 });
  await page.locator('#snap-req-run').click();
  const q = req('COR', [0.243, 182], 0.25, 0.5);
  expect(q.without).toEqual(['> 100,000', '> 100,000', '> 100,000', '> 100,000']);
  expect(await column(page, 'snap-req-body', 'r-without', 'text')).toEqual(q.without);
  expect(await column(page, 'snap-req-body', 'exact-without', 'text')).toEqual(['4 or fewer', '4 or fewer', '4 or fewer', '4 or fewer']);
  await expect(page.locator('#snap-req-notes')).toContainText('R prints "> 100,000" although the target is already reached at the smallest sample size');
  // a non-significant original study
  await fill(page, { 'snap-o-r': 0.1, 'snap-o-n': 100, 'snap-pprob': 0.75, 'snap-pow': 0.8 });
  await page.locator('#snap-req-run').click();
  await expect(page.locator('#snap-req-status')).toContainText('The original study is not significant');
  expect(await column(page, 'snap-req-body', 'r-with', 'text')).toEqual(['no answer (NA)', 'no answer (NA)', 'no answer (NA)', 'no answer (NA)']);
  expect(await column(page, 'snap-req-body', 'exact-with', 'text')).toEqual(['not given', 'not given', 'not given', 'not given']);
  await page.locator('#snap-run').click();
  await expect(page.locator('#snap-notes')).toContainText('not above the cut-off the correction assumes');
  await expect(page.locator('#snap-status')).toContainText('Read the note below before using it.');
});
