import { test, expect } from '@playwright/test';
import { loadExample, runBrowserR, compareInPage } from '../../../scripts/xplat/live-browser.mjs';
const app = 'nma-inconsistency';

test('live netmeta example and one planted estimate', async ({ page }) => {
  await loadExample(page, app);
  const { data, result, reference } = await runBrowserR(page, app);
  expect(result.ok, result.error).toBe(true);
  const rows = await compareInPage(page, data, reference);
  console.log(`LIVE ${app} ${rows.filter(r=>r.pass).length}/${rows.length}`, result.versions);
  expect(rows.length).toBeGreaterThanOrEqual(6);
  expect(rows.filter(r=>!r.pass)).toEqual([]);
  const planted = await compareInPage(page, data, reference, true);
  expect(planted.filter(r=>!r.pass).map(r=>r.key)).toEqual(['split.0.direct']);
});

test('current snapshot reads results without fitting and rejects pending/refused input', async ({ page }) => {
  await loadExample(page, app);
  const before = await page.evaluate(() => {
    const a=AlmLiveAdapters['nma-inconsistency'];
    window.fitNMA=()=>{throw Error('Unexpected refit');};
    const s=a.currentState();
    return a.appValues(s);
  });
  expect(before.length).toBeGreaterThanOrEqual(6);
  await page.fill('#src','A,B,.2,.1');
  await expect(page.evaluate(()=>AlmLiveAdapters['nma-inconsistency'].currentState())).rejects.toThrow(/out of date/);
  await page.click('#btn-run');
  await expect(page.evaluate(()=>AlmLiveAdapters['nma-inconsistency'].currentState())).rejects.toThrow(/At least 3/);
});

// A three-arm study (S1) with Paule-Mandel: the page fits multi-arm studies as netmeta does, so R
// must solve PM on netmeta's random-effects Q, not the independent-rows equation. With the
// independent-rows equation R's tau2 differed and 48 of 52 rows were reported as mismatches.
const MULTIARM = `A, B, -0.30, 0.14832397, S1
A, C, -0.50, 0.15811388, S1
B, C, -0.20, 0.16431677, S1
A, B, -0.25, 0.10, S2
A, C, -0.62, 0.12, S3
B, C, -0.10, 0.11, S4
A, D, -0.48, 0.14, S5
C, D, 0.15, 0.13, S6
B, D, -0.35, 0.15, S7
A, B, 0.20, 0.09, S8`;
test('a multi-arm study with Paule-Mandel: R solves the same tau2 equation; all rows pass', async ({ page }) => {
  await page.goto(`/${app}/index.html`);
  await page.waitForFunction(app => Boolean(window.AlmLiveAdapters?.[app]), app);
  await page.fill('#src', MULTIARM);
  await page.selectOption('#f-model', 'PM');
  await page.click('#btn-run');
  await expect(page.locator('#dbt')).toContainText('PM');
  const { data, result, reference } = await runBrowserR(page, app);
  expect(result.ok, result.error).toBe(true);
  const rows = await compareInPage(page, data, reference);
  console.log(`LIVE ${app} multi-arm PM ${rows.filter(r=>r.pass).length}/${rows.length}`);
  expect(rows.length).toBe(52);
  expect(rows.filter(r=>!r.pass)).toEqual([]);
});
