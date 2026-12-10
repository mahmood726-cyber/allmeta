// [B4] nma-inconsistency: scale-relative pivot. Run in three browsers: npx playwright test -c b4.config.mjs b4-nma-inconsistency-pivot
// The page's matrix inversion refused pivots below an absolute 1e-14, so the same network with effects and SEs
// multiplied by 1e8 was refused as "Network fit is singular or numerically invalid." (fixed effect too).
// (1) x1e8, fixed effect and DerSimonian-Laird, two-arm network and a network with a three-arm study: the page
//     analyses the data and shows the same comparisons, z, p, verdicts and global test as at x1, which match netmeta;
// (2) a disconnected network is still refused at x1e8.
// Reference values: tests/fixtures/b4-nma-inconsistency-pivot-reference.R (netmeta).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../fixtures/b4-nma-inconsistency-pivot-reference.json', import.meta.url), 'utf8'));
const BENIGN = /frame-ancestors' is ignored when delivered via/;
test.describe.configure({ timeout: 120_000 });
const text = (net, s) => ref.networks[net].map(r => [r.A, r.B, r.te * s, r.se * s, r.study].join(',')).join('\n');
const refCase = (net, model) => ref.cases.find(c => c.network_name === net && c.scale === 1 && c.model === model);
const fmt = (x, d = 3) => x.toFixed(d);

async function open(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  await page.goto('/nma-inconsistency/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window._almLastInco === 'function' && window._almLastInco() && window.AlmIncoPlus, null, { timeout: 15000 });
  return errors;
}
async function analyse(page, model, data) {
  await page.locator('#f-model').selectOption(model);
  await page.locator('#src').fill(data);
  await page.locator('#btn-run').click();
}
// Comparison, z, p and verdict of every main-table row, and the global-test line.
async function read(page) {
  await expect(page.locator('#ns-body tr').first()).toBeVisible();
  const rows = await page.locator('#ns-body tr').evaluateAll(trs =>
    trs.map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent.trim())).map(r => [r[0], r[4], r[5], r[6]]));
  const dbt = (await page.locator('#dbt p').first().textContent()).replace(/\s+/g, ' ').trim();
  const status = await page.evaluate(() => window._almLastInco().status || 'ok');
  return { rows, dbt, status };
}

for (const net of ['two', 'multi']) for (const model of ['FE', 'DL']) {
  test(`${net} ${model} x1e8: analysed (not refused as singular), same results as x1 and netmeta`, async ({ page }) => {
    const errors = await open(page);
    await analyse(page, model, text(net, 1));
    const one = await read(page);
    await analyse(page, model, text(net, 1e8));
    await expect(page.locator('#dbt')).not.toContainText('singular');
    const far = await read(page);
    expect(far.status).toBe('ok');
    expect(far.rows).toEqual(one.rows);
    expect(far.dbt).toEqual(one.dbt);
    const R = refCase(net, model);
    expect(far.rows.length).toBe(R.splits.length);
    for (const s of R.splits) {
      expect(far.rows.find(r => r[0] === s.label), `row ${s.label}`).toEqual(
        [s.label, fmt(s.z, 2), fmt(s.p, 3), s.p < 0.05 ? 'inconsistent' : 'consistent']);
    }
    expect(far.dbt).toContain(`Q = ${R.global.Q.toFixed(2)}, df = ${R.global.df}, p = ${R.global.p.toFixed(3)}`);
    const tau2 = await page.evaluate(() => window._almLastInco().tau2);
    expect(Math.abs(tau2 / 1e16 - R.tau2) / Math.max(1, R.tau2), `tau2 / 1e16 = ${tau2 / 1e16}, netmeta x1 ${R.tau2}`).toBeLessThanOrEqual(1e-6);
    expect(errors).toEqual([]);
  });
}

test('a disconnected network is still refused at x1e8', async ({ page }) => {
  const errors = await open(page);
  await analyse(page, 'FE', 'A,B,30000000,12000000,s1\nB,C,20000000,13000000,s2\nA,C,60000000,17000000,s3\nD,E,10000000,11000000,s4\nE,F,40000000,19000000,s5\nD,F,45000000,23000000,s6');
  await expect(page.locator('#dbt')).toHaveText('The treatment network is disconnected.');
  await expect(page.locator('#ns-body tr')).toHaveCount(0);
  expect(await page.evaluate(() => window._almLastInco().status)).toBe('refused');
  expect(errors).toEqual([]);
});
