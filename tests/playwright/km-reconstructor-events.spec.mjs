/**
 * Regression for the km-reconstructor total-events bug: an impossible totEvents
 * (> cohort) used to inflate the reconstructed cohort (totEvents=99999, N0=200 ->
 * N=111190). Requirement for EVERY method: the cohort is never inflated and events never
 * exceed it. The heuristic additionally redistributes events<->censoring so a valid total is
 * (closely) hit. The Guyot method (the default since allmeta#762) is R IPDfromKM 0.1.10, which uses
 * tot.events only after the last at-risk time; on the built-in example the risk table covers the
 * whole follow-up, so R gives 200 subjects and 81 events for totals NA, 50 and 99999 (R 4.6.0,
 * checked 5 Dec 2026), and the page must give the same.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const URL = ALM_BASE_URL + '/km-reconstructor/index.html';

test('total-events constraint never inflates the cohort', async ({ page }) => {
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window.__almKM === 'function', { timeout: 10000 });

  const r = await page.evaluate(() => {
    const curve = document.getElementById('curve').value;
    const risk = document.getElementById('risk').value;
    const N0 = parseInt(risk.split(/\r?\n/)[0].split(',')[1], 10); // first risk row's n
    const run = (m) => ({
      none:  window.__almKM(curve, risk, NaN, m),
      huge:  window.__almKM(curve, risk, 99999, m),  // impossible: > cohort
      valid: window.__almKM(curve, risk, 50, m),     // plausible
    });
    return { N0, heuristic: run('heuristic'), guyot: run('guyot'), dflt: window.__almKM(curve, risk, 50) };
  });
  console.log('  km:', JSON.stringify({ N0: r.N0, h: [r.heuristic.none.n, r.heuristic.huge.n, r.heuristic.valid.events], g: [r.guyot.none.n, r.guyot.huge.n, r.guyot.valid.events] }));

  for (const m of ['heuristic', 'guyot']) {
    const x = r[m];
    // No-constraint baseline reconstructs the full cohort.
    expect(x.none.n, m + ': full cohort').toBe(r.N0);
    // Impossible totEvents must NOT inflate the cohort (was 111190).
    expect(x.huge.n, m + ': cohort not inflated by impossible totEvents').toBeLessThanOrEqual(r.N0);
    expect(x.huge.events, m + ': events cannot exceed cohort').toBeLessThanOrEqual(r.N0);
    expect(x.valid.n, m + ': cohort preserved under a valid total').toBe(r.N0);
  }
  // Heuristic: a valid constraint (closely) hits the requested events.
  expect(Math.abs(r.heuristic.valid.events - 50), 'heuristic: events ~ requested total').toBeLessThanOrEqual(5);
  // Guyot = R IPDfromKM: 200 subjects, 81 events whatever total is given on this example.
  for (const k of ['none', 'huge', 'valid']) {
    expect([r.guyot[k].n, r.guyot[k].events], 'guyot ' + k + ' = IPDfromKM').toEqual([200, 81]);
  }
  // The hook's default is the page's default method.
  expect([r.dflt.n, r.dflt.events]).toEqual([r.guyot.valid.n, r.guyot.valid.events]);
});
