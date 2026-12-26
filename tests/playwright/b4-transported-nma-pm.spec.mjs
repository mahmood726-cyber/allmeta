// [B4] transported-nma: unit-free Paule-Mandel tau2. Run in three browsers: npx playwright test -c b4.config.mjs b4-transported-nma-pm
// AlmMultiplicativeNMA._tau2_PM (shared/multiplicative-nma.js) bracketed and stopped on absolute constants
// (hi = max(0.01, Q/df); hi - lo < 1e-12), so the same network with effects and SEs multiplied by 1e-8 silently gave
// tau2 / s^2 = 3008 instead of 0.1239 and P-scores of ~0.5 for every treatment instead of 0.04 / 0.48 / 0.98.
// (1) At x1e-8, x1e-4 and x1e4 the page shows the same ranking table (source and target P-scores, delta) as at x1, and
//     the P-scores and tau2 / s^2 match the R reference (tests/fixtures/b4-transported-nma-pm-reference.R).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../fixtures/b4-transported-nma-pm-reference.json', import.meta.url), 'utf8'));
const BENIGN = /frame-ancestors' is ignored when delivered via/;
test.describe.configure({ timeout: 120_000 });
const contrasts = s => ref.rows.map(r => [r.study, r.trtA, r.trtB, r.yi * s, r.sei * s].join(', ')).join('\n');
const covariates = ['study, age'].concat(ref.rows.map(r => r.study + ', ' + r.age)).join('\n');

async function open(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  await page.goto('/transported-nma/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.AlmTransportedNMA && window.__almTransportedNMA, null, { timeout: 15000 });
  return errors;
}
async function analyse(page, s) {
  await page.locator('#f-contrasts').fill(contrasts(s));
  await page.locator('#f-cov').fill(covariates);
  await page.locator('#f-target').fill('age=' + ref.target.age);
  await page.locator('#btn-run').click();
  await expect(page.locator('#ranks tbody tr').first()).toBeVisible();
  const rows = await page.locator('#ranks tbody tr').evaluateAll(trs =>
    trs.map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent.trim())));
  const r = await page.evaluate(() => window.__lastTNMA && { src: window.__lastTNMA.source.tau2, tgt: window.__lastTNMA.transported.tau2 });
  return { rows, r };
}

test('x1e-8, x1e-4 and x1e4 give the x1 ranking, which matches the R reference', async ({ page }) => {
  const errors = await open(page);
  const one = await analyse(page, 1);
  const byName = Object.fromEntries(one.rows.map(r => [r[0], r]));
  ref.treatments.forEach((t, i) => {
    expect(byName[t][1], `source P-score ${t}`).toBe(ref.source.pScore[i].toFixed(3));
    expect(byName[t][2], `target P-score ${t}`).toBe(ref.transported.pScore[i].toFixed(3));
  });
  for (const s of [1e-8, 1e-4, 1e4]) {
    const far = await analyse(page, s);
    expect(far.rows, `x${s} ranking table`).toEqual(one.rows);
    for (const k of ['src', 'tgt']) {
      const R = (k === 'src' ? ref.source : ref.transported).tau2;
      const rel = Math.abs(far.r[k] / (s * s) - R) / R;
      expect(rel, `x${s} ${k} tau2 / s^2 = ${far.r[k] / (s * s)}, R x1 ${R}`).toBeLessThanOrEqual(1e-6);
    }
  }
  expect(errors).toEqual([]);
});
