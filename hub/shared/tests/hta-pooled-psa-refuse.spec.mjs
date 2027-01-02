/**
 * HTA page, section "Evidence to model": an input whose standard error is so large that a probabilistic draw is not a number stops the run
 * for all three model types (Markov: by the run, naming the input; tree and survival: by the input check or the run), and the page shows no numbers from a run the draws did not make.
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
function watch(page) { const errs = []; page.on('pageerror', (e) => errs.push(e.message)); return errs; }
const run = (page) => page.locator('#pm-run').dispatchEvent('click');
async function open(page) {
  await page.addInitScript(() => { try { localStorage.setItem('hta-tutorial-completed', 'true'); localStorage.setItem('hta_tutorial_seen', 'true'); } catch (e) { /* off */ } });
  await page.goto(BASE + '/HTA/index.html', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.evaluate(() => !!window.HtaPooledModelUI && !!window.PooledTree)).toBe(true);
  await page.click('#btn-demo'); await page.locator('.nav-item[data-section="pooled-model"]').click();
  await expect(page.locator('#section-pooled-model')).toBeVisible();
}

test('a standard error too large to draw from refuses the run for Markov, tree and survival; a sensible one runs', async ({ page }) => {
  test.setTimeout(240000);
  const errs = watch(page); await open(page);
  await page.selectOption('#pm-direction', 'bad'); await page.fill('#pm-iter', '300');
  const cases = [['markov', '#pm-se-cint', 'drugInt'], ['tree', '#pm-t-se-cint', 'drugInt'], ['psm', '#pm-s-se-cint', 'drugInt']];
  for (const [type, se, key] of cases) {
    await page.selectOption('#pm-model-type', type);
    const orig = await page.locator(se).inputValue(); const setSe = (v) => page.locator(se).evaluate((el, x) => { el.value = x; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, v);
    await run(page); await expect(page.locator('#pm-message'), type + ' runs with its own SE').toHaveText(''); await expect(page.locator('#pm-results')).toBeVisible();
    const before = await page.evaluate(() => window.HtaPooledModelUI.last().prob.meanDeltaCost);
    await setSe('1e300'); await run(page);
    const msg = await page.locator('#pm-message').textContent();
    if (type === 'markov') { expect(msg, type).toMatch(/draw \d+ of 300 has a value that is not a number for "/); expect(msg).toContain('never replaced by the typed value or left out'); }
    else expect(msg, type + ' is refused (by the input check or by the run)').toMatch(/not a number for "|too large/);   // tree and survival check the SE against the value first
    await expect(page.locator('#pm-results'), type + ' shows no results from the refused run').toBeHidden(); expect(await page.evaluate(() => window.HtaPooledModelUI.last()), type + ' keeps no last run').toBeNull(); expect(await page.inputValue('#pm-handoff'), type + ' leaves no hand-off').toBe('');
    await setSe(orig); await run(page); await expect(page.locator('#pm-message'), type + ' recovers').toHaveText('');
    const after = await page.evaluate(() => window.HtaPooledModelUI.last().prob.meanDeltaCost); expect(Math.abs(after - before)).toBeLessThan(1e-9 * Math.max(1, Math.abs(before)));
    console.log(type + ': ' + msg.slice(0, 90));
  }
  expect(errs).toEqual([]);
});
