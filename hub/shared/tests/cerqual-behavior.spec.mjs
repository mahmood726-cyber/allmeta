/**
 * cerqual-behavior.spec.mjs — GRADE-CERQual (Lewin 2018) worst-component
 * anchoring. Deterministic: worst of the four components (none<minor<
 * mod<ser); none/minor → High; mod → Moderate; ser → Low, or Very low
 * if serious in >=2 components; missing component defaults to none.
 * Constructed oracle.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

const APP_URL = ALM_BASE_URL + '/cerqual/';

test.describe('cerqual', () => {
  test('loads, no console errors, hook present', async ({ page }) => {
    const errs = [];
    const benign = t => (t.includes('frame-ancestors') &&
      t.includes('Content Security Policy')) || t.includes('ERR_CONNECTION_REFUSED');
    page.on('console', m => {
      if (m.type() === 'error' && !benign(m.text())) errs.push(m.text());
    });
    page.on('pageerror', e => { if (!benign(e.message)) errs.push(e.message); });
    await page.goto(APP_URL);
    await page.waitForFunction(() => typeof window.__almCerqual === 'function',
      { timeout: 10_000 });
    expect(errs, 'console errors: ' + errs.join('; ')).toEqual([]);
  });

  test('worst-component anchoring → confidence', async ({ page }) => {
    await page.goto(APP_URL);
    await page.waitForFunction(() => typeof window.__almCerqual === 'function',
      { timeout: 10_000 });
    const c = (r) => page.evaluate((x) => window.__almCerqual(x), r);
    const C = (m, co, a, re) =>
      ({ method: m, coherence: co, adequacy: a, relevance: re });

    // all none / all minor / mixed none-minor → High.
    expect(await c(C('none', 'none', 'none', 'none')))
      .toEqual({ worst: 'none', conf: 'High' });
    expect(await c(C('minor', 'minor', 'minor', 'minor')))
      .toEqual({ worst: 'minor', conf: 'High' });
    expect((await c(C('none', 'minor', 'none', 'minor'))).conf).toBe('High');

    // any moderate (worst) → Moderate.
    expect(await c(C('none', 'mod', 'minor', 'none')))
      .toEqual({ worst: 'mod', conf: 'Moderate' });

    // exactly one serious → Low (serious worst, nSer=1).
    expect(await c(C('ser', 'mod', 'minor', 'none')))
      .toEqual({ worst: 'ser', conf: 'Low' });

    // serious in >=2 components → Very low.
    expect(await c(C('ser', 'ser', 'minor', 'none')))
      .toEqual({ worst: 'ser', conf: 'Very low' });
    expect((await c(C('ser', 'mod', 'ser', 'ser'))).conf).toBe('Very low');

    // serious dominates moderate (worst-anchor), single serious → Low.
    expect((await c(C('mod', 'mod', 'mod', 'ser'))).conf).toBe('Low');

    // a component nobody assessed is never read as "no concerns".
    expect(await c({ method: 'mod' }))
      .toEqual({ worst: 'unrated', conf: 'Not yet rated' });
    expect(await c({})).toEqual({ worst: 'unrated', conf: 'Not yet rated' });
  });
  // Lewin et al. 2018, Implement Sci 13(Suppl 1) papers 3-6: each component
  // is judged as "No or very minor concerns", "Minor concerns", "Moderate
  // concerns" or "Serious concerns".
  test('component levels use the GRADE-CERQual names; series cited correctly',
    async ({ page }) => {
      await page.goto(APP_URL);
      const opts = await page.locator('select[data-k="method"]').first()
        .locator('option').allTextContents();
      expect(opts.map(t => t.trim())).toEqual([
        'Not assessed',
        'No or very minor concerns', 'Minor concerns',
        'Moderate concerns', 'Serious concerns']);
      const header = await page.textContent('header');
      expect(header).toMatch(/Implement Sci 2018;13\(Suppl 1\)/);
      expect(header).not.toMatch(/PLOS Med 2018/);
    });
  // Lewin 2018 paper 2, Table 4, example B1: minor concerns in all four components -> Moderate.
  // The automatic rating gives High there, so the page must not claim it reproduces the guidance.
  test('footer presents the automatic rating as a starting point, not the CERQual judgement',
    async ({ page }) => {
      await page.goto(APP_URL);
      const f = await page.textContent('footer');
      expect(f).not.toMatch(/reproduces the qualitative reasoning/i);
      expect(f).toMatch(/starting point/i);
      expect(f).toMatch(/several components can lower/i);
    });
});
