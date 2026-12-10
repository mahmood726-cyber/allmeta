// [B4] nma-inconsistency: unit-free Paule-Mandel tau2. Run in three browsers: npx playwright test -c b4.config.mjs b4-nma-inconsistency-pm
// tau2_PM() bracketed and stopped on absolute constants (hi = max(0.001, Q/df); hi - lo < 1e-13 * max(1, mid)), so the same
// network with effects and SEs multiplied by 1e-8 silently gave tau2 / s^2 = 271 instead of 0.0154 and different tests.
// (1) Paule-Mandel at x1e-8, x1e-4 and x1e8, two-arm network and a network with a three-arm study: the page shows the same
//     comparisons, z, p, verdicts and global test as at x1, and these and tau2 / s^2 match the R reference
//     (root of netmeta's own Q(tau2) = df; tests/fixtures/b4-nma-inconsistency-pm-reference.R).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../fixtures/b4-nma-inconsistency-pm-reference.json', import.meta.url), 'utf8'));
const BENIGN = /frame-ancestors' is ignored when delivered via/;
test.describe.configure({ timeout: 120_000 });
const text = (net, s) => ref.networks[net].map(r => [r.A, r.B, r.te * s, r.se * s, r.study].join(',')).join('\n');
const refCase = net => ref.cases.find(c => c.network_name === net);
const fmt = (x, d = 3) => x.toFixed(d);

async function open(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  await page.goto('/nma-inconsistency/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window._almLastInco === 'function' && window._almLastInco() && window.AlmIncoPlus, null, { timeout: 15000 });
  return errors;
}
async function analyse(page, data) {
  await page.locator('#f-model').selectOption('PM');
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

for (const net of ['two', 'multi']) {
  test(`${net} PM: x1e-8, x1e-4 and x1e8 give the x1 results, which match the R reference`, async ({ page }) => {
    const errors = await open(page);
    const R = refCase(net);
    await analyse(page, text(net, 1));
    const one = await read(page);
    for (const s of [1e-8, 1e-4, 1e8]) {
      await analyse(page, text(net, s));
      const far = await read(page);
      expect(far.status, `x${s}`).toBe('ok');
      expect(far.rows, `x${s} node-split rows`).toEqual(one.rows);
      expect(far.dbt, `x${s} global test`).toEqual(one.dbt);
      const tau2 = await page.evaluate(() => window._almLastInco().tau2);
      const rel = Math.abs(tau2 / (s * s) - R.tau2) / R.tau2;
      expect(rel, `x${s}: tau2 / s^2 = ${tau2 / (s * s)}, R x1 ${R.tau2}`).toBeLessThanOrEqual(1e-6);
    }
    expect(one.rows.length).toBe(R.splits.length);
    for (const s of R.splits) {
      expect(one.rows.find(r => r[0] === s.label), `row ${s.label}`).toEqual(
        [s.label, fmt(s.z, 2), fmt(s.p, 3), s.p < 0.05 ? 'inconsistent' : 'consistent']);
    }
    expect(one.dbt).toContain(`Q = ${R.global.Q.toFixed(2)}, df = ${R.global.df}, p = ${R.global.p.toFixed(3)}`);
    expect(errors).toEqual([]);
  });
}
