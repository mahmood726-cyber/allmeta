/**
 * robins-i-behavior.spec.mjs — ROBINS-I (Sterne 2016) per-domain D1–D7
 * + worst-domain overall. Deterministic; constructed oracle
 * (answer sets hand-derived from each judge()). overall = crit > ser >
 * ni (any unanswered domain) > mod > low (matches the documented footer).
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

const APP_URL = ALM_BASE_URL + '/robins-i/';

// Per-domain "low" presets (form the all-low baseline study).
const L = {
  D1: { '1.1': 'Y', '1.2': 'Y', '1.3': 'Y', '1.4': 'Y', '1.5': 'Y', '1.6': 'N' },
  D2: { '2.1': 'N', '2.2': 'Y', '2.3': 'Y', '2.4': 'N' },
  D3: { '3.1': 'Y', '3.2': 'Y', '3.3': 'N' },
  D4: { '4.1': 'N', '4.2': 'N', '4.3': 'Y' },
  D5: { '5.1': 'Y', '5.2': 'N', '5.3': 'N', '5.4': 'Y' },
  D6: { '6.1': 'N', '6.2': 'N', '6.3': 'Y', '6.4': 'Y', '6.5': 'N' },
  D7: { '7.1': 'N', '7.2': 'N', '7.3': 'N', '7.4': 'N' },
};
// Per-domain presets at mod / ser / crit.
const P = {
  D1: { mod: { '1.1': 'Y', '1.2': 'Y', '1.3': 'Y', '1.4': 'Y', '1.5': 'Y', '1.6': 'NI' },
        ser: { '1.1': 'Y', '1.2': 'Y', '1.3': 'Y', '1.4': 'N', '1.5': 'Y', '1.6': 'N' },
        crit: { '1.1': 'Y', '1.2': 'Y', '1.3': 'Y', '1.4': 'Y', '1.5': 'Y', '1.6': 'Y' } },
  D2: { mod: { '2.1': 'Y', '2.2': 'Y', '2.3': 'Y', '2.4': 'N' },
        ser: { '2.1': 'Y', '2.2': 'Y', '2.3': 'N', '2.4': 'N' },
        crit: { '2.1': 'Y', '2.2': 'Y', '2.3': 'Y', '2.4': 'Y' } },
  D3: { mod: { '3.1': 'Y', '3.2': 'N', '3.3': 'N' },
        ser: { '3.1': 'N', '3.2': 'Y', '3.3': 'N' } },
  D4: { mod: { '4.1': 'Y', '4.2': 'N', '4.3': 'Y' },
        ser: { '4.1': 'Y', '4.2': 'Y', '4.3': 'N' } },
  D5: { mod: { '5.1': 'N', '5.2': 'N', '5.3': 'N', '5.4': 'Y' },
        ser: { '5.1': 'N', '5.2': 'N', '5.3': 'N', '5.4': 'N' } },
  D6: { mod: { '6.1': 'Y', '6.2': 'N', '6.3': 'Y', '6.4': 'Y', '6.5': 'N' },
        ser: { '6.1': 'Y', '6.2': 'Y', '6.3': 'Y', '6.4': 'Y', '6.5': 'N' },
        crit: { '6.1': 'N', '6.2': 'N', '6.3': 'Y', '6.4': 'Y', '6.5': 'Y' } },
  D7: { mod: { '7.1': 'NI', '7.2': 'N', '7.3': 'N', '7.4': 'N' },
        ser: { '7.1': 'Y', '7.2': 'N', '7.3': 'N', '7.4': 'N' },
        crit: { '7.1': 'N', '7.2': 'N', '7.3': 'N', '7.4': 'Y' } },
};

test.describe('robins-i', () => {
  test('loads, no console errors, hook present', async ({ page }) => {
    const errs = [];
    const benign = t => (t.includes('frame-ancestors') &&
      t.includes('Content Security Policy')) || t.includes('ERR_CONNECTION_REFUSED');
    page.on('console', m => {
      if (m.type() === 'error' && !benign(m.text())) errs.push(m.text());
    });
    page.on('pageerror', e => { if (!benign(e.message)) errs.push(e.message); });
    await page.goto(APP_URL);
    await page.waitForFunction(() => typeof window.__almRobinsI === 'function',
      { timeout: 10_000 });
    expect(errs, 'console errors: ' + errs.join('; ')).toEqual([]);
  });

  test('per-domain D1–D7 judgments + worst-domain overall', async ({ page }) => {
    await page.goto(APP_URL);
    await page.waitForFunction(() => typeof window.__almRobinsI === 'function',
      { timeout: 10_000 });
    const ev = (a) => page.evaluate((x) => window.__almRobinsI(x), a);
    const withDom = (id, preset) => ({ ...L, [id]: preset });

    // Per-domain: each level embedded in an otherwise all-low study.
    for (const id of Object.keys(P)) {
      expect((await ev(withDom(id, L[id])))[id], `${id} low`).toBe('low');
      for (const lvl of Object.keys(P[id])) {
        expect((await ev(withDom(id, P[id][lvl])))[id], `${id} ${lvl}`)
          .toBe(lvl);
      }
    }

    // Overall = worst domain.
    expect((await ev(L)).overall, 'all low → low').toBe('low');
    expect((await ev(withDom('D4', P.D4.mod))).overall, 'one mod → mod')
      .toBe('mod');
    expect((await ev(withDom('D3', P.D3.ser))).overall, 'one ser → ser')
      .toBe('ser');
    expect((await ev(withDom('D7', P.D7.crit))).overall, 'one crit → crit')
      .toBe('crit');
    // ser present alongside mod → ser (worse wins).
    expect((await ev({ ...L, D4: P.D4.mod, D3: P.D3.ser })).overall,
      'mod+ser → ser').toBe('ser');

    // Unanswered domains. Sterne 2016 (BMJ 355:i4919), Table 2: Critical if any domain is critical, Serious if any is
    // serious; "No information" only when there is no clear indication of serious or critical risk.
    const D1open = { '1.1': 'Y', '1.2': 'Y', '1.3': 'Y', '1.4': 'Y', '1.5': 'Y' }; // 1.6 missing
    const niPlus = async (o) => ev({ ...L, D1: D1open, ...o });
    expect((await niPlus({})).D1, 'D1 unanswered → ni').toBe('ni');
    expect((await niPlus({ D7: P.D7.crit })).overall, 'crit + ni → crit').toBe('crit');
    expect((await niPlus({ D3: P.D3.ser })).overall, 'ser + ni → ser').toBe('ser');
    expect((await niPlus({ D3: P.D3.ser, D7: P.D7.crit })).overall, 'ser + crit + ni → crit').toBe('crit');
    expect((await niPlus({ D4: P.D4.mod })).overall, 'mod + ni → ni').toBe('ni');
    expect((await niPlus({})).overall, 'low + ni → ni').toBe('ni');
    expect((await ev({})).overall, 'nothing answered → ni').toBe('ni');
  });
  // ROBINS-I (Sterne 2016) tool, question 1.1: "If N/PN to 1.1: the study can
  // be considered to be at low risk of bias due to confounding and no further
  // signalling questions need be considered."
  test('D1: no potential for confounding (1.1 N/PN) is Low, no further questions needed',
    async ({ page }) => {
      await page.goto(APP_URL);
      await page.waitForFunction(() => typeof window.__almRobinsI === 'function',
        { timeout: 10_000 });
      const d1 = async (a) => (await page.evaluate((x) => window.__almRobinsI(x), { ...L, D1: a })).D1;
      // Remaining D1 questions answered "No information" (they do not apply)
      expect(await d1({ '1.1': 'N', '1.2': 'NI', '1.3': 'NI', '1.4': 'NI', '1.5': 'NI', '1.6': 'NI' })).toBe('low');
      // ... or "No" (no adjustment was needed)
      expect(await d1({ '1.1': 'PN', '1.2': 'N', '1.3': 'N', '1.4': 'N', '1.5': 'N', '1.6': 'N' })).toBe('low');
      // ... or left blank
      expect(await d1({ '1.1': 'N' })).toBe('low');
      // 1.1 Y/PY/NI still needs the other questions
      expect(await d1({ '1.1': 'NI' })).toBe('ni');
      expect(await d1({ '1.1': 'Y', '1.2': 'Y', '1.3': 'Y', '1.4': 'N', '1.5': 'Y', '1.6': 'N' })).toBe('ser');
    });
  // The page's signalling questions and rules are its own (ROBINS-I 2016
  // publishes no answer-to-judgement algorithm), so it must say so, and the
  // badges must use the ROBINS-I judgement names, not internal codes.
  test('says it is a simplified, adapted tool; badges use the judgement names',
    async ({ page }) => {
      await page.goto(APP_URL);
      await page.evaluate(() => document.querySelectorAll('details').forEach(d => d.open = true));
      const pick = async (d, a) => {
        for (const [q, v] of Object.entries(a))
          await page.check(`input[name="${d}-${q}"][value="${v}"]`, { force: true });
      };
      for (const d of Object.keys(L)) await pick(d, L[d]);
      await pick('D4', P.D4.mod);
      await pick('D3', P.D3.ser);
      await pick('D7', P.D7.crit);
      await page.click('#btn-eval');
      expect(await page.textContent('#dom-D4 [data-verdict]')).toBe('MODERATE');
      expect(await page.textContent('#dom-D3 [data-verdict]')).toBe('SERIOUS');
      expect(await page.textContent('#dom-D7 [data-verdict]')).toBe('CRITICAL');
      const header = await page.textContent('header');
      expect(header).toMatch(/simplified, adapted tool/i);
      expect(header).toMatch(/does not implement the official ROBINS-I/i);
      // Most of the questions DO follow the published wording; only some are adapted or added.
      expect(header).not.toMatch(/most of its signalling questions are adapted/i);
      expect(header).toMatch(/adapted or added/i);
      expect(header).toMatch(/BMJ\s*2016;355:i4919/);
    });
});
