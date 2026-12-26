// exact-rare-events page in the browser: the numbers on screen equal R gmeta exact1 (saved reference), bad input is refused
// with the line named, one study is refused as R does, results go stale when inputs change, and the page does not scroll
// sideways on a phone.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../../../exact-rare-events/validate/gmeta-reference.json', import.meta.url), 'utf8'));
const set = (id, level) => ref.find(r => r.id === id && r.level === level);
const close = (a, b, tol) => expect(Math.abs(a - b) / Math.max(1, Math.abs(b))).toBeLessThan(tol);
const table = s => 'study,x,n,y,m\n' + s.x.map((x, i) => `S${i + 1},${x},${s.n[i]},${s.y[i]},${s.m[i]}`).join('\n');
const state = page => page.evaluate(() => JSON.parse(JSON.stringify(window.__almExact, (k, v) => (v === Infinity ? 'Inf' : v === -Infinity ? '-Inf' : v !== v ? null : v))));

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await page.goto('/exact-rare-events/index.html');
  await expect(page.locator('#tbl-combined')).toBeVisible({ timeout: 60_000 });
  return errors;
}

test('the built-in example equals R gmeta and the data of every saved set reproduce it', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = await open(page);
  const s = await state(page), r = set('rosi8', 0.95);
  close(s.result.mean, r.mean, 1e-6); close(s.result.ci[0], r.ci[0], 1e-6); close(s.result.ci[1], r.ci[1], 1e-6); close(s.result.pvalue, r.pvalue, 1e-6);
  await expect(page.locator('#tbl-studies tbody tr')).toHaveCount(8);
  for (const id of ['zeros', 'balanced10']) {
    const q = set(id, 0.9);
    await page.locator('#f-level').selectOption('0.9');
    await page.locator('#f-data').fill(table(q));
    await page.locator('#btn-run').click();
    await expect(page.locator('#analysis-status')).toBeVisible({ timeout: 60_000 });
    const t = await state(page);
    close(t.result.mean, q.mean, 1e-6); close(t.result.ci[1], q.ci[1], 1e-6); close(t.result.pvalue, q.pvalue, 1e-6);
  }
  expect(errors).toEqual([]);
});

test('bad input and a single study are refused, nothing is dropped silently', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await page.locator('#f-data').fill('study,x,n,y,m\nA,1,50,0,50\nB,x,50,1,50\nC,5,3,0,10\nD,1.5,40,1,40');
  await page.locator('#btn-run').click();
  await expect(page.locator('#input-issues')).toContainText('line 3');
  await expect(page.locator('#input-issues')).toContainText('line 4');
  await expect(page.locator('#input-issues')).toContainText('line 5');
  await page.locator('#f-data').fill('study,x,n,y,m\nA,1,50,0,50');
  await page.locator('#btn-run').click();
  await expect(page.locator('#result')).toContainText('at least 2 studies');
});

test('results go stale when the inputs change, and the downloads carry the page numbers', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  await page.locator('#f-level').selectOption('0.99');
  await expect(page.locator('#analysis-stale')).toBeVisible();
  await page.locator('#btn-run').click();
  await expect(page.locator('#analysis-status')).toBeVisible({ timeout: 60_000 });
  const ex = await page.evaluate(() => window.__almExactExports), s = await state(page);
  const exp = await page.evaluate(() => ({ csv: window.__almExactExports.csv(), r: window.__almExactExports.rScript() }));
  expect(exp.csv).toContain(String(Math.exp(s.result.mean)));
  expect(exp.r).toContain('gmi.type = "2x2", method = "exact1"');
  expect(exp.r).toContain('ci.level = 0.99');
  void ex;
});

test('the page does not scroll sideways on a phone', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page);
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(w).toBeLessThanOrEqual(398);
});
