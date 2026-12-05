// [B4] nma-dose-response-app "WebR: Verify with R metafor" card: the agreement check is not vacuous at a small
// effect unit. Run in three browsers: npx playwright test -c b4.config.mjs b4-dose-response-webr-tol
// webrTol() floored the tolerance at an absolute 1e-6 (capped at 5e-7 for 6 decimals), so with effects x1e-5 any
// page value was ticked. The card's own functions (webrTol, checkMatch) are read from index.html, injected and run in
// the browser against the page's own DLEstimator and the pinned metafor values.
// R reference: tests/fixtures/b4-dose-response-webr-tol-reference.{R,json} (metafor 5.2.1 rma DL).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../fixtures/b4-dose-response-webr-tol-reference.json', import.meta.url), 'utf8'));
test.describe.configure({ timeout: 120_000 });
const BENIGN = /frame-ancestors' is ignored when delivered via/;
const html = readFileSync(new URL('../../nma-dose-response-app/index.html', import.meta.url), 'utf8');
function grab(name) {
  const i = html.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('function ' + name + ' not found');
  let d = 0;
  for (let k = html.indexOf('{', i); k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) return html.slice(i, k + 1); }
  throw new Error('unbalanced ' + name);
}

test('WebR card: metafor agreement ticks at x1 and x1e-5; planted errors are refused at both', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push('PAGE: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !BENIGN.test(m.text())) errors.push(m.text()); });
  await page.goto('/nma-dose-response-app/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.DLEstimator && window.DLEstimator.calculate, null, { timeout: 30000 });
  // the page CSP has no 'unsafe-eval' but allows inline scripts: inject the card's two functions as one
  await page.addScriptTag({ content: grab('webrTol') + '\n' + grab('checkMatch') + '\nwindow.__b4webr = { webrTol, checkMatch };' });
  const out = await page.evaluate((ref) => {
    const { checkMatch } = window.__b4webr;
    return ref.cases.map((cs) => {
      const a = window.DLEstimator.calculate(ref.yi.map((v) => v * cs.s), ref.se.map((v) => v * cs.s));
      const plant = (f) => { const b = JSON.parse(JSON.stringify(a)); f(b); return checkMatch(cs, b); };
      return {
        s: cs.s, agree: checkMatch(cs, a),
        tau2Zero: plant((b) => { b.tau2 = 0; }), effectOff: plant((b) => { b.effect *= 1.001; }),
        seOff: plant((b) => { b.se *= 1.001; }), ciOff: plant((b) => { b.ci.lower *= 1.001; })
      };
    });
  }, ref);
  for (const r of out) {
    expect(r.agree, `x${r.s}: page DL agrees with metafor`).toBe(true);
    for (const k of ['tau2Zero', 'effectOff', 'seOff', 'ciOff']) expect(r[k], `x${r.s}: planted ${k} must be refused`).toBe(false);
  }
  expect(errors).toEqual([]);
});
