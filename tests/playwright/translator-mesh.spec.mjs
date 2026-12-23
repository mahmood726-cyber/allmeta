/**
 * Regression for search-translator fixes:
 *  #3 [Mesh:NoExp] (do-NOT-explode) was inverted to /exp ([mh "term"]); now maps to
 *     non-exploded forms (Embase /de, CENTRAL [mh ^"term"]).
 *  #2 unsupported/unquoted PubMed field tags leaked into Embase output with no warning;
 *     now a residual-tag warning fires.
 */
import { test, expect } from '@playwright/test';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const URL = ALM_BASE_URL + '/search-translator/index.html';
const BENIGN = /frame-ancestors' is ignored when delivered via (?:a <meta>|an HTML meta) element/;

test('search-translator: NoExp not inverted to explode; untranslated tags warned', async ({ page }) => {
  const errors = [];
  page.on('console', m => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGE: ' + e.message));

  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window.__almTranslate === 'function', { timeout: 10000 });

  const r = await page.evaluate(() => {
    const noexp = window.__almTranslate('"heart failure"[Mesh:NoExp]');
    const exp = window.__almTranslate('"heart failure"[Mesh]');
    const badtag = window.__almTranslate('"cancer"[sb]');   // [sb] has no Embase equivalent
    const la = window.__almTranslate('"english"[la]');       // [la] now maps to Embase :la
    return {
      noexpCentral: noexp.central,
      expCentral: exp.central,
      badEmbase: badtag.embase,
      badWarns: badtag.warnings,
      laEmbase: la.embase,
    };
  });
  console.log('  translator:', JSON.stringify(r));

  // NoExp → CENTRAL non-exploded form [mh ^"…"]; plain Mesh → [mh "…"] (no caret).
  expect(r.noexpCentral, 'NoExp → non-exploded [mh ^…]').toContain('[mh ^"heart failure"]');
  expect(r.expCentral, 'plain Mesh → exploded [mh …]').toContain('[mh "heart failure"]');
  expect(r.expCentral, 'plain Mesh is NOT marked no-explode').not.toContain('^');
  // [la] is translated (Embase :la), no longer left as a PubMed tag.
  expect(r.laEmbase, '[la] → Embase :la').toBe("'english':la");
  // A tag with no equivalent is marked and warned, never left silently in the Embase string.
  expect(r.badEmbase, 'unsupported tag marked NOT TRANSLATED').toContain('NOT TRANSLATED');
  expect(r.badWarns.some(w => /No Embase equivalent/.test(w) && w.includes('[sb]')), 'untranslated-tag warning fired').toBe(true);

  expect(errors, 'no console errors').toEqual([]);
});
