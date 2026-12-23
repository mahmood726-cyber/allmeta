// prediction-interval-ma page in the browser: the numbers on screen equal R pimeta (saved reference: the three built-in
// examples at 95%, every method, bootstrap at B = 25000 and seed 3141592), bad input is refused with the line named,
// results go stale when inputs change, the downloads carry the same numbers, and the page does not scroll sideways on a phone.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../../../prediction-interval-ma/validate/pimeta-reference.json', import.meta.url), 'utf8'));
const R = v => (v === null ? NaN : v === 'Inf' ? Infinity : v === '-Inf' ? -Infinity : v);
const close = (a, b, tol = 1e-8) => expect(Math.abs(a - b) / Math.max(1, Math.abs(b))).toBeLessThan(tol);
const fmt = x => { const a = Math.abs(x); const d = Math.max(0, 3 - Math.floor(Math.log10(a))); return x.toFixed(Math.min(d, 12)); };

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await page.goto('/prediction-interval-ma/index.html');
  await expect(page.locator('#tbl-methods')).toBeVisible({ timeout: 60_000 });
  return errors;
}
const state = page => page.evaluate(() => { const l = window.__almPima; return l ? JSON.parse(JSON.stringify(l, (k, v) => (v === Infinity ? 'Inf' : v === -Infinity ? '-Inf' : v !== v ? null : v))) : null; });
async function choose(page, example) { await page.locator('#f-example').selectOption(example); await expect(page.locator('#analysis-status')).toBeVisible({ timeout: 60_000 }); }

test('the first example is built in and every method on screen equals R pimeta', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await open(page);
  const e = ref.examples['log-odds-12'];
  const s = await state(page);
  expect(s.studies.length).toBe(12);
  for (const m of Object.keys(e.pima)) for (const f of ['muhat', 'lpi', 'upi', 'lci', 'uci', 'tau2h']) close(R(s.results[m][f]) ?? NaN, R(e.pima[m][f]), 1e-10);
  // pimeta stops PL/BC at uniroot's default tolerance (about 1.2e-4); the page solves in unit-free coordinates to 1e-10
  for (const m of ['PL', 'BC']) for (const f of ['lci', 'uci']) close(s.results[m][f], e.cima[m][f], 1e-4);
  for (const f of ['lpi', 'upi', 'lci', 'uci']) close(s.results.boot[f], e.boot[f], 1e-9);
  const row = page.locator('#tbl-methods tbody tr', { hasText: 'Higgins' });
  await expect(row).toContainText(fmt(e.pima.HTS.lpi));
  await expect(row).toContainText(fmt(e.pima.HTS.upi));
  await expect(page.locator('#plot svg')).toBeVisible();
  await expect(page.locator('#tbl-studies tbody tr')).toHaveCount(12);
  expect(errors).toEqual([]);
});

test('a small example: Kenward-Roger degrees of freedom are shown, and with too few studies the interval is withheld as R does', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await page.locator('#f-method').selectOption('HK');
  await choose(page, 'small-6');
  const e = ref.examples['small-6'], s = await state(page);
  for (const m of Object.keys(e.pima)) for (const f of ['lpi', 'upi', 'lci', 'uci']) close(s.results[m][f], R(e.pima[m][f]), 1e-10);
  const h = ref.sets[15];   // no heterogeneity, 10 studies: nu - 1 < 0, qt is NaN in R
  await page.locator('#f-data').fill('study,y,se\n' + h.y.map((v, i) => `S${i + 1},${v},${h.se[i]}`).join('\n'));
  await page.locator('#btn-run').click();
  await expect(page.locator('#analysis-status')).toBeVisible({ timeout: 60_000 });
  const s2 = await state(page);
  expect(s2.results.KR.lpi).toBeNull();
  await expect(page.locator('#kr-note')).toContainText('degrees of freedom');
});

test('bad input is refused naming the line, nothing is left out silently', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await page.locator('#f-data').fill('study,y,se\nA,0.1,0.1\nB,abc,0.1\nC,0.3,-0.2\nD,0.2,0');
  await page.locator('#btn-run').click();
  const issues = page.locator('#input-issues');
  await expect(issues).toContainText('line 3');
  await expect(issues).toContainText('line 4');
  await expect(issues).toContainText('line 5');
  expect(await state(page)).toBeNull();
});

test('decimal commas with semicolons and a variance column are read', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await page.locator('#f-method').selectOption('HTS');
  await page.locator('#f-data').fill('study;y;v\nA;0,10;0,04\nB;0,25;0,0225\nC;0,40;0,09\nD;0,05;0,01');
  await page.locator('#btn-run').click();
  await expect(page.locator('#analysis-status')).toBeVisible({ timeout: 60_000 });
  const s = await state(page);
  expect(s.studies.map(x => x.se)).toEqual([0.2, 0.15, 0.3, 0.1].map(x => expect.closeTo(x, 10)));
});

test('results go stale when an input changes, and downloads carry the page numbers', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await page.locator('#f-method').selectOption('HK');
  await page.locator('#f-level').selectOption('0.9');
  await expect(page.locator('#analysis-stale')).toBeVisible();
  await page.locator('#btn-run').click();
  await expect(page.locator('#analysis-status')).toBeVisible({ timeout: 60_000 });
  const x = await page.evaluate(() => ({ csv: window.__almPimaExports.csv(), r: window.__almPimaExports.rScript() }));
  const s = await state(page);
  expect(x.csv).toContain(String(s.results.HK.lpi));
  expect(x.r).toContain('library(pimeta)');
  expect(x.r).toContain('method = "HK"');
  expect(x.r).toContain('alpha <- 0.1');
  expect(x.r).toContain('y  <- c(');
});

test('no sideways scrolling at 390 px, with results shown', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page);
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(w).toBeLessThanOrEqual(390);
});

test('2 studies with HTS chosen draw no plot; one study clears the old plot and table; B must be a whole number; a study named "constructor" is fine', async ({ page }) => {
  test.setTimeout(180_000);
  await open(page);
  await page.locator('#f-method').selectOption('HTS');
  await page.locator('#f-data').fill('study,y,se\nA,0.1,0.1\nB,0.3,0.2');
  await page.locator('#btn-run').click();
  await expect(page.locator('#plot-none')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#plot svg')).toHaveCount(0);
  await page.locator('#f-data').fill('study,y,se\nA,0.1,0.1');
  await page.locator('#btn-run').click();
  await expect(page.locator('#result')).toContainText('No result');
  await expect(page.locator('#plot svg')).toHaveCount(0);
  await expect(page.locator('#tbl-studies')).toHaveCount(0);
  await expect(page.locator('#tbl-methods')).toHaveCount(0);
  await expect(page.locator('#btn-csv')).toBeDisabled();
  await page.locator('#f-method').selectOption('HK');
  await page.locator('#f-B').fill('2.9');
  await page.locator('#f-data').fill('study,y,se\nconstructor,0.1,0.1\nB,0.3,0.2\nC,0.2,0.15');
  await page.locator('#btn-run').click();
  await expect(page.locator('#input-issues')).toContainText('whole number');
  expect(await state(page)).toBeNull();
  await page.locator('#f-B').fill('2000');
  await page.locator('#btn-run').click();
  await expect(page.locator('#analysis-status')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#tbl-studies')).toContainText('constructor');
});
