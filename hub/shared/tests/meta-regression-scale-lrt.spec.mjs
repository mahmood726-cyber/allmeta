// meta-regression, location-scale option: the p-value of the log tau2 slope is the likelihood-ratio one; the Wald one stays, labelled.
// Reference: validation/location-scale-lrt/reference.R (metafor anova() of two ML fits).
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
const ref = JSON.parse(readFileSync(new globalThis.URL('../../../validation/location-scale-lrt/reference.json', import.meta.url), 'utf8'));
const URL = (process.env.ALM_BASE_URL || '') + '/meta-regression/';
const text = c => c.y.map((y, i) => `S${i + 1}, ${y}, ${Math.sqrt(c.v[i])}, ${c.x[i]}`).join('\n');
const cards = page => page.locator('#stats-wrap .stat').evaluateAll(s => Object.fromEntries(s.map(e => [e.querySelector('.k').textContent, e.querySelector('.v').textContent])));
const MAIN = 'Does τ² change with x? (likelihood ratio)', WALD = 'Wald p for α₁ (secondary, misses real change more often)';
async function run(page, c, on = true) { await page.goto(URL, { waitUntil: 'load' }); await page.fill('#f-data', text(c)); await page.setChecked('#f-scale', on); await page.click('#btn-run'); }

for (const id of ['simulated 21', 'varying_scale', 'dat.raudenbush1985 weeks']) test(`main p-value is metafor's anova(), Wald is secondary: ${id}`, async ({ page }) => {
  const c = ref.cases.find(x => x.id === id); await run(page, c); const s = await cards(page), keys = Object.keys(s);
  expect(s[MAIN]).toBe(`χ²(1) = ${c.LRT.toFixed(2)}, p = ${c.p.toFixed(3)}`);
  // simulated 21: the fit is at the edge, the page has no Wald standard error; metafor prints p = 0.978
  expect(s[WALD]).toBe(id === 'simulated 21' ? 'not available (τ² = 0 boundary)' : c.wald.toFixed(3));
  expect(keys.indexOf(MAIN)).toBeLessThan(keys.indexOf(WALD));
  expect(s['LS α₁ (log τ² slope)']).not.toContain('p =');
});

test('option off: no scale test on the page or in the R script; on: the script contains the comparison', async ({ page }) => {
  const c = ref.cases.find(x => x.id === 'varying_scale'); await run(page, c, false); expect(Object.keys(await cards(page)).join()).not.toContain('likelihood ratio');
  const script = async () => { const [d] = await Promise.all([page.waitForEvent('download'), page.click('#btn-rscript')]); return readFileSync(await d.path(), 'utf8'); };
  expect(await script()).not.toContain('anova('); await page.check('#f-scale'); expect(await script()).toContain('anova(ls1, ls0)');
});

test('390 px: the new cards do not widen the page (it is already too wide on main, see pull request 1244); axe finds nothing in the results', async ({ page }) => {
  const width = () => page.evaluate(() => document.documentElement.scrollWidth);
  await page.setViewportSize({ width: 390, height: 800 }); await run(page, ref.cases[1], false); const before = await width();
  await page.check('#f-scale'); await expect(page.locator('#stats-wrap')).toContainText(MAIN); expect(await width()).toBeLessThanOrEqual(before);
  expect((await new AxeBuilder({ page }).include('#stats-wrap').analyze()).violations.map(v => v.id)).toEqual([]);
});
