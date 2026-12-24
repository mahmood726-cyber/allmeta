// Lane B of the brms bench (classes: a status label that depends on the unit of the effects; a mean whose
// meaning depends on row order without the page saying so).
// everything-model: (1) the outcome means are for the reference period, which is the first period in the
// input, so reversing the rows moves them (-0.2068 to -0.1822 for "primary" on the page's example); the page
// must name the reference period beside the means. (2) the fit summary must read the same when the same data
// are entered in another unit: the EM warm-up stops at its limit at one unit and early at another although the
// estimates (from the profile search) are identical after rescaling.
import { test, expect } from '@playwright/test';

const HEAD = 'study,time,outcome,yi,vi,rob';
const ROWS = [
  ['S1', '2020', 'primary', -0.30, 0.010, 'low'], ['S1', '2020', 'secondary', -0.20, 0.012, 'low'],
  ['S2', '2020', 'primary', -0.25, 0.011, 'low'], ['S2', '2020', 'secondary', -0.18, 0.012, 'low'],
  ['S3', '2021', 'primary', -0.40, 0.014, 'some'], ['S3', '2021', 'secondary', -0.30, 0.015, 'some'],
  ['S4', '2022', 'primary', -0.20, 0.011, 'low'], ['S4', '2022', 'secondary', -0.15, 0.013, 'low'],
  ['S5', '2023', 'primary', -0.55, 0.013, 'high'], ['S5', '2023', 'secondary', -0.45, 0.014, 'high'],
  ['S6', '2024', 'primary', -0.42, 0.012, 'low'], ['S6', '2024', 'secondary', -0.32, 0.013, 'low'],
];
function text(rows, scale) {
  return [HEAD].concat(rows.map((r) => [r[0], r[1], r[2], (r[3] * scale).toExponential(12), (r[4] * scale * scale).toExponential(12), r[5]].join(','))).join('\n');
}
async function fit(page, src, separate) {
  await page.fill('#src', src);
  if (separate) await page.check('#f-outcome-var'); else await page.uncheck('#f-outcome-var');
  await page.click('#btn-run');
  await page.waitForFunction(() => window.__almLastEverything && window.__almLastEverything());
  return page.evaluate(() => {
    const r = window.__almLastEverything();
    const cards = [...document.querySelectorAll('#meta .card')].map((c) => c.textContent);
    const ref = document.getElementById('mu-ref');
    return { fitCard: cards.find((c) => /^(Iterations|Fit)/.test(c)) || null, ref: ref ? ref.textContent : null,
             mu: r.mu.primary.estimate, se: r.mu.primary.se, tau2: r.tau2_delta, refTime: r.ref_time };
  });
}

test('the reference period is named beside the outcome means, and follows the row order', async ({ page }) => {
  await page.goto('/everything-model/');
  const a = await fit(page, text(ROWS, 1), false);
  expect(a.refTime).toBe('2020');
  expect(a.ref).toContain('2020');
  expect(a.ref).toMatch(/reference period/i);
  const b = await fit(page, text(ROWS.slice().reverse(), 1), false);
  expect(b.refTime).toBe('2024');
  expect(b.ref).toContain('2024');
  expect(b.ref).not.toContain('2020');
  // the means are for different periods, so they differ (documented behaviour, now labelled)
  expect(Math.abs(a.mu - b.mu)).toBeGreaterThan(0.01);
  const c = await fit(page, text(ROWS, 1), true);
  expect(c.ref).toContain('2020');
});

test('an edit clears the reference-period line with the rest of the fit', async ({ page }) => {
  await page.goto('/everything-model/');
  await fit(page, text(ROWS, 1), false);
  await page.fill('#src', text(ROWS, 1) + '\n');
  expect(await page.evaluate(() => document.getElementById('mu-ref').textContent)).toBe('');
});

test('the fit summary reads the same in every unit; estimates rescale exactly', async ({ page }) => {
  await page.goto('/everything-model/');
  const a = await fit(page, text(ROWS, 1), false);
  for (const s of [1e-6, 1e-3, 1e3, 1e6]) {
    const b = await fit(page, text(ROWS, s), false);
    expect(b.fitCard, `fit card at unit ${s}`).toBe(a.fitCard);
    expect(Math.abs(b.mu / s - a.mu)).toBeLessThan(1e-7 * Math.abs(a.mu));
    expect(Math.abs(b.se / s - a.se)).toBeLessThan(1e-6 * a.se);
  }
});
