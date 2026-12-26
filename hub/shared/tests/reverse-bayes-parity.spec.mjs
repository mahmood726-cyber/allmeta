/**
 * reverse-bayes-parity.spec.mjs: the reverse-Bayes page, run in a real browser, against the
 * ReplicationSuccess 1.3.3 source check (reverse-bayes/validate/replicationsuccess-source-check.json,
 * R 4.5.1, 14 cases). Each case is typed into the page's own fields and the page's own Analyse
 * button is pressed; the result the page holds (window._almLastRevBayes) is compared with R.
 * The other reverse-bayes tests run in a node VM or need Chrome at a Windows path; this one
 * runs in the same Chromium/Firefox/WebKit projects as the rest of the suite.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const APP_URL = ALM_BASE_URL + '/reverse-bayes/';
const REF = JSON.parse(readFileSync(
  new globalThis.URL('../../../reverse-bayes/validate/replicationsuccess-source-check.json', import.meta.url), 'utf-8'));
const BENIGN = /frame-ancestors|ERR_CONNECTION/;

test('reverse-Bayes page matches ReplicationSuccess on all 14 cases, in the browser', async ({ page }) => {
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errs.push(m.text()); });
  page.on('pageerror', (e) => { if (!BENIGN.test(e.message)) errs.push(e.message); });
  await page.goto(APP_URL);
  const rel = (g, e) => Math.abs(g - e) / Math.max(Math.abs(e), 1e-300);
  for (const c of REF.cases) {
    const got = await page.evaluate((c) => {
      document.getElementById('scale').value = c.ratio ? 'ratio' : 'diff';
      for (const k of ['est', 'lo', 'hi', 'alpha']) document.getElementById(k).value = String(c[k]);
      document.getElementById('run').click();
      return window._almLastRevBayes;
    }, c);
    expect(got, c.id + ': page produced a result').not.toBeNull();
    const r = got.r;
    const pairs = [['se', r.se, c.se], ['z', r.z, c.z], ['pObs', r.pObs, c.pObs],
      ['pIntrinsicHeld', r.intrinsic && r.intrinsic.scepticalP, c.pIntrinsicHeld],
      ['thresholdIntrinsicHeld', r.intrinsic && r.intrinsic.pLimit, c.thresholdIntrinsicHeld],
      ['criticalPriorVar', r.sceptical && r.sceptical.priorVar, c.criticalPriorVar]];
    for (const [name, g, e] of pairs) {
      if (e == null || !Number.isFinite(e)) continue;
      expect(rel(g, e), `${c.id}: ${name} page=${g} R=${e}`).toBeLessThan(1e-9);
    }
  }
  expect(errs, 'console errors: ' + errs.join('; ')).toEqual([]);
});
