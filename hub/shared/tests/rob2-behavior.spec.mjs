/**
 * rob2-behavior.spec.mjs — Cochrane RoB 2 (Sterne 2019) algorithm.
 *
 * Deterministic per-domain signaling-question judgments + the overall
 * aggregation. Constructed oracle (answer sets hand-derived from the
 * implemented Sterne logic). Also pins the contract-drift fix: multiple
 * "some concerns" domains do NOT auto-upgrade to High (reviewer
 * judgment, per the corrected footer), and a High domain takes precedence
 * over a non-judged ("ni") domain in the overall (any High domain -> High).
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

const APP_URL = ALM_BASE_URL + '/rob2/';

// Per-domain answer presets, each checked against the RoB 2 guidance
// mapping tables (Higgins et al. 2019 full guidance, Tables 4, 6, 10, 12, 14).
const L1 = { '1.1': 'Y', '1.2': 'Y', '1.3': 'N' };
const S1 = { '1.1': 'N', '1.2': 'Y', '1.3': 'N' };   // concealed but not random -> Some
const H1 = { '1.1': 'Y', '1.2': 'N', '1.3': 'N' };   // not concealed -> High
const L2 = { '2.1': 'N', '2.2': 'N', '2.3': 'N', '2.4': 'N', '2.5': 'N', '2.6': 'Y', '2.7': 'N' };
const S2 = { '2.1': 'Y', '2.2': 'N', '2.3': 'NI', '2.4': 'N', '2.5': 'N', '2.6': 'Y', '2.7': 'N' };
const H2 = { '2.1': 'N', '2.2': 'N', '2.3': 'N', '2.4': 'N', '2.5': 'N', '2.6': 'N', '2.7': 'Y' };
const L3 = { '3.1': 'Y', '3.2': 'N', '3.3': 'Y', '3.4': 'Y' };
const S3 = { '3.1': 'N', '3.2': 'N', '3.3': 'Y', '3.4': 'N' };
const H3 = { '3.1': 'N', '3.2': 'N', '3.3': 'Y', '3.4': 'Y' };
const L4 = { '4.1': 'N', '4.2': 'N', '4.3': 'N', '4.4': 'N', '4.5': 'N' };
const S4 = { '4.1': 'N', '4.2': 'N', '4.3': 'Y', '4.4': 'Y', '4.5': 'N' };
const H4 = { '4.1': 'Y', '4.2': 'N', '4.3': 'N', '4.4': 'N', '4.5': 'N' };
const L5 = { '5.1': 'Y', '5.2': 'N', '5.3': 'N' };
const S5 = { '5.1': 'N', '5.2': 'N', '5.3': 'N' };
const H5 = { '5.1': 'Y', '5.2': 'Y', '5.3': 'N' };
const ALLLOW = { D1: L1, D2: L2, D3: L3, D4: L4, D5: L5 };

test.describe('rob2', () => {
  test('loads, no console errors, hook present', async ({ page }) => {
    const errs = [];
    const benign = t => (t.includes('frame-ancestors') &&
      t.includes('Content Security Policy')) || t.includes('ERR_CONNECTION_REFUSED');
    page.on('console', m => {
      if (m.type() === 'error' && !benign(m.text())) errs.push(m.text());
    });
    page.on('pageerror', e => { if (!benign(e.message)) errs.push(e.message); });
    await page.goto(APP_URL);
    await page.waitForFunction(() => typeof window.__almRoB2 === 'function',
      { timeout: 10_000 });
    expect(errs, 'console errors: ' + errs.join('; ')).toEqual([]);
  });

  test('per-domain D1–D5 judgments + overall aggregation (Sterne 2019)',
    async ({ page }) => {
      await page.goto(APP_URL);
      await page.waitForFunction(() => typeof window.__almRoB2 === 'function',
        { timeout: 10_000 });
      const ev = (a) => page.evaluate((x) => window.__almRoB2(x), a);
      const withDom = (id, preset) => ({ ...ALLLOW, [id]: preset });

      // Per-domain: each preset embedded in an otherwise all-low study.
      for (const [id, lo, so, hi] of [
        ['D1', L1, S1, H1], ['D2', L2, S2, H2], ['D3', L3, S3, H3],
        ['D4', L4, S4, H4], ['D5', L5, S5, H5]]) {
        expect((await ev(withDom(id, lo)))[id], `${id} low`).toBe('low');
        expect((await ev(withDom(id, so)))[id], `${id} some`).toBe('some');
        expect((await ev(withDom(id, hi)))[id], `${id} high`).toBe('high');
      }

      // Overall aggregation.
      expect((await ev(ALLLOW)).overall, 'all low → low').toBe('low');
      expect((await ev(withDom('D3', H3))).overall, 'any high → high')
        .toBe('high');
      expect((await ev(withDom('D1', S1))).overall, 'one some → some')
        .toBe('some');

      // Contract-drift pin: TWO some-concerns domains do NOT auto-upgrade
      // to High (left to reviewer judgment; matches corrected footer).
      const twoSome = { ...ALLLOW, D1: S1, D4: S4 };
      expect((await ev(twoSome)).overall,
        'two some-concerns → still Some (not auto-High)').toBe('some');

      // High precedence: any High domain makes the overall High even while another domain is unanswered.
      const niPlusHigh = {
        ...ALLLOW,
        D1: { '1.1': 'Y', '1.2': 'Y' },   // 1.3 missing → D1 ni
        D3: H3,                            // a High domain present
      };
      const r = await ev(niPlusHigh);
      expect(r.D1, 'D1 unanswered → ni').toBe('ni');
      expect(r.overall, 'high precedence over ni').toBe('high');
    });
  // Rows of the guidance mapping tables that the earlier simplified rules got wrong.
  test('guidance table rows (D1-D4)', async ({ page }) => {
    await page.goto(APP_URL);
    await page.waitForFunction(() => typeof window.__almRoB2 === 'function',
      { timeout: 10_000 });
    const one = async (id, a) => (await page.evaluate((x) => window.__almRoB2(x), { [id]: a }))[id];
    // Table 4: 1.1 Y/PY/NI, 1.2 Y/PY, 1.3 N/PN/NI -> Low
    expect(await one('D1', { '1.1': 'Y', '1.2': 'Y', '1.3': 'NI' })).toBe('low');
    expect(await one('D1', { '1.1': 'NI', '1.2': 'PY', '1.3': 'N' })).toBe('low');
    // Table 3: concealed AND (not random OR baseline problem) -> Some concerns
    expect(await one('D1', { '1.1': 'N', '1.2': 'Y', '1.3': 'N' })).toBe('some');
    expect(await one('D1', { '1.1': 'Y', '1.2': 'Y', '1.3': 'Y' })).toBe('some');
    // Table 6 part 2: no appropriate analysis but no substantial impact -> Some, not High
    expect(await one('D2', { '2.1': 'N', '2.2': 'N', '2.6': 'N', '2.7': 'N' })).toBe('some');
    // Table 6 part 1: deviations affected the outcome but were balanced -> Some
    expect(await one('D2', { '2.1': 'Y', '2.2': 'Y', '2.3': 'Y', '2.4': 'Y', '2.5': 'Y', '2.6': 'Y' })).toBe('some');
    // ... and unbalanced -> High
    expect(await one('D2', { '2.1': 'Y', '2.2': 'Y', '2.3': 'Y', '2.4': 'Y', '2.5': 'N', '2.6': 'Y' })).toBe('high');
    // Questions the algorithm does not reach need no answer
    expect(await one('D2', { '2.1': 'N', '2.2': 'N', '2.6': 'Y' })).toBe('low');
    // Table 10: 3.3 Y/PY/NI and 3.4 NI -> High
    expect(await one('D3', { '3.1': 'N', '3.2': 'N', '3.3': 'Y', '3.4': 'NI' })).toBe('high');
    // Table 12: 4.4 N/PN -> Low whatever 4.5 says; 4.2 NI caps at Some
    expect(await one('D4', { '4.1': 'N', '4.2': 'N', '4.3': 'Y', '4.4': 'N', '4.5': 'Y' })).toBe('low');
    expect(await one('D4', { '4.1': 'N', '4.2': 'NI', '4.3': 'N', '4.4': 'N', '4.5': 'N' })).toBe('some');
    expect(await one('D4', { '4.1': 'N', '4.2': 'N', '4.3': 'Y', '4.4': 'NI', '4.5': 'NI' })).toBe('high');
  });

  // Every answer combination of every domain against an independent
  // implementation written from the guidance mapping tables.
  test('every signalling-answer combination matches the guidance tables', async ({ page }) => {
    await page.goto(APP_URL);
    await page.waitForFunction(() => typeof window.__almRoB2 === 'function',
      { timeout: 10_000 });
    const bad = await page.evaluate(() => {
      const Y = v => v === 'Y' || v === 'PY', Nn = v => v === 'N' || v === 'PN', NI = v => v === 'NI';
      const worst = (a, b) => (a === 'high' || b === 'high') ? 'high' : (a === 'some' || b === 'some') ? 'some' : 'low';
      const O = {
        D1: a => Nn(a['1.2']) ? 'high' : NI(a['1.2']) ? (Y(a['1.3']) ? 'high' : 'some')
          : (Y(a['1.3']) || Nn(a['1.1'])) ? 'some' : 'low',
        D2: a => {
          const p1 = (Nn(a['2.1']) && Nn(a['2.2'])) ? 'low' : Nn(a['2.3']) ? 'low' : NI(a['2.3']) ? 'some'
            : Nn(a['2.4']) ? 'some' : Y(a['2.5']) ? 'some' : 'high';
          const p2 = Y(a['2.6']) ? 'low' : Nn(a['2.7']) ? 'some' : 'high';
          return worst(p1, p2);
        },
        D3: a => (Y(a['3.1']) || Y(a['3.2']) || Nn(a['3.3'])) ? 'low' : Nn(a['3.4']) ? 'some' : 'high',
        D4: a => (Y(a['4.1']) || Y(a['4.2'])) ? 'high'
          : (Nn(a['4.3']) || Nn(a['4.4'])) ? (Nn(a['4.2']) ? 'low' : 'some')
          : Nn(a['4.5']) ? 'some' : 'high',
        D5: a => (Y(a['5.2']) || Y(a['5.3'])) ? 'high'
          : (Nn(a['5.2']) && Nn(a['5.3'])) ? (Y(a['5.1']) ? 'low' : 'some') : 'some',
      };
      const QS = { D1: ['1.1', '1.2', '1.3'], D2: ['2.1', '2.2', '2.3', '2.4', '2.5', '2.6', '2.7'],
        D3: ['3.1', '3.2', '3.3', '3.4'], D4: ['4.1', '4.2', '4.3', '4.4', '4.5'], D5: ['5.1', '5.2', '5.3'] };
      const V = ['Y', 'PY', 'PN', 'N', 'NI'];
      const out = [];
      for (const [d, qs] of Object.entries(QS)) {
        const rec = (i, a) => {
          if (i === qs.length) {
            const got = window.__almRoB2({ [d]: a })[d], want = O[d](a);
            if (got !== want && out.length < 10) out.push(d + ' ' + JSON.stringify(a) + ' got ' + got + ' want ' + want);
            return;
          }
          for (const v of V) rec(i + 1, { ...a, [qs[i]]: v });
        };
        rec(0, {});
      }
      return out;
    });
    expect(bad).toEqual([]);
  });
});
