/**
 * [B3/B17] pubbias-tests, two-by-two mode: every test analyses the SAME study set.
 *
 * Defect: parseBinary applies the 0.5 correction to any zero cell, so a double-zero study (no events in
 * either group) becomes log OR 0 with a finite SE and was analysed by Egger, Begg, trim-and-fill,
 * Thompson-Sharp, the selection model and the funnel, while petersTest/harbordTest filtered it out.
 * The tests silently saw different data.
 *
 * Rule (meta::metabin default allstudies = FALSE; metafor escalc drop00 = TRUE): a study with no events
 * in either group, or with events in every participant of both groups, is excluded before EVERY test,
 * and the page names how many and which input lines.
 *
 * R reference: pubbias-tests/validate/b3-double-zero.R -> b3-double-zero.json (R 4.6.0, metafor 5.2.1,
 * meta 8.5.0). Tolerance 1e-6, absolute.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';

const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const PAGE = ALM_BASE_URL + '/pubbias-tests/index.html';
const __dirname = fileURLToPath(new URL('.', import.meta.url));
const R = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'pubbias-tests', 'validate', 'b3-double-zero.json'), 'utf-8'));
const TOL = 1e-6;
// The page loads ~30 scripts; allow for a loaded machine (navigation alone has taken > 30 s here).
test.setTimeout(180_000);
const asText = d => d.input.map(r => [r.e1, r.n1, r.e2, r.n2].join(', ')).join('\n');

async function runBinary(page, text) {
  await page.goto(PAGE, { waitUntil: 'domcontentloaded', timeout: 150_000 });
  await page.waitForFunction(() => !!window.__almPubBiasEngine && typeof window._almLastPubbias === 'function', null, { timeout: 60_000 });
  await page.selectOption('#format', 'binary');
  await page.fill('#src', text);
  await page.click('#btn-run');
}

function near(label, app, ref) {
  expect(Number.isFinite(app), label + ' app value ' + app).toBe(true);
  expect(Math.abs(app - ref), label + ': page ' + app + ' vs R ' + ref).toBeLessThanOrEqual(TOL);
}

for (const [name, d] of Object.entries(R.datasets)) {
  test(`B17 ${name}: every test uses the R study set (k ${d.k_input} -> ${d.k_used}) and matches R`, async ({ page }) => {
    await runBinary(page, asText(d));
    const res = await page.evaluate(() => window._almLastPubbias());
    expect(res, 'analysis ran').not.toBeNull();
    // The study set: same k for every test, equal to meta::metabin's k.
    expect(res.k, 'studies analysed (meta::metabin k)').toBe(d.k_used);
    expect(res.k_input).toBe(d.k_input);
    expect(res.excluded_studies.map(e => e.line)).toEqual(d.excluded_lines);
    expect(res.tests_k).toEqual({ egger: d.k_used, begg: d.k_used, trimfill: d.k_used, peters: d.k_used, harbord: d.k_used, thompson: d.k_used });
    // Every statistic against R on that set.
    near('Egger t', res.egger_t, d.egger.statistic); near('Egger p', res.egger_p, d.egger.p);
    near('Begg tau', res.begg_tau, d.begg.tau); near('Begg p', res.begg_p, d.begg.p);
    expect(res.tf_k0).toBe(d.trimfill.k0); near('trim-and-fill est', res.tf_est, d.trimfill.est); near('trim-and-fill se', res.tf_se, d.trimfill.se);
    near('Peters t', res.peters_t, d.peters.statistic); near('Peters p', res.peters_p, d.peters.p);
    near('Harbord t', res.harbord_t, d.harbord.statistic); near('Harbord p', res.harbord_p, d.harbord.p);
    near('Thompson-Sharp z', res.thompson_z, d.thompson.statistic); near('Thompson-Sharp p', res.thompson_p, d.thompson.p);
    // The funnel shows the same studies.
    await expect(page.locator('#funnel circle')).toHaveCount(d.k_used);
    // The page says so, naming the count and the lines.
    const note = page.locator('#study-set');
    await expect(note).toBeVisible();
    await expect(note).toContainText('every test below uses the same ' + d.k_used + ' of ' + d.k_input + ' studies');
    await expect(note).toContainText(String(d.k_input - d.k_used) + ' excluded');
    for (const line of d.excluded_lines) await expect(note).toContainText('line ' + line);
  });
}

test('B17: Verify-in-R, the shared bus and the PET-PEESE/leave-one-out panel get the same study set', async ({ page }) => {
  const d = R.datasets.two_double_zero;
  await runBinary(page, asText(d));
  const n = await page.evaluate(() => ({ validator: window.__almValidatorStudies().length, bus: window.__almPubbiasBusStudies().length }));
  expect(n).toEqual({ validator: d.k_used, bus: d.k_used });
  await page.click('#plus-run');
  await expect(page.locator('#plus-k')).toContainText('k = ' + d.k_used);
  await expect(page.locator('#plus-status')).not.toContainText('Identity check FAILED');
  // one row per study, the all-studies row and the caution row
  await expect(page.locator('#plus-loo-body tr')).toHaveCount(d.k_used + 2);
});

test('B17: exclusion that leaves fewer than five studies refuses with the reason, never silently', async ({ page }) => {
  await runBinary(page, '12, 150, 18, 150\n8, 90, 14, 90\n0, 50, 0, 50\n20, 220, 35, 220\n5, 60, 10, 60\n0, 30, 0, 35');
  await expect(page.locator('#body')).toContainText('Current k = 4');
  await expect(page.locator('#study-set')).toContainText('2 excluded');
  expect(await page.evaluate(() => window._almLastPubbias())).toBeNull();
});

test('B17: two-by-two input with nothing to exclude still states the common study set', async ({ page }) => {
  await runBinary(page, '12, 150, 18, 150\n8, 90, 14, 90\n20, 220, 35, 220\n5, 60, 10, 60\n15, 180, 22, 180\n3, 40, 9, 40\n25, 300, 32, 300');
  await expect(page.locator('#study-set')).toContainText('every test below uses the same 7 of 7 studies');
  const res = await page.evaluate(() => window._almLastPubbias());
  expect(res.excluded_studies).toEqual([]);
});
