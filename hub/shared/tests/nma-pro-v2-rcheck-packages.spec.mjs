// nma-pro-v2, "Validate with R": every package that the R code loads must be installed by the page.
// R itself is replaced by a stand-in that knows only the packages the page installed and, like R, refuses library() for any
// other one. (With jsonlite missing the real check stopped with "there is no package called 'jsonlite'".)
import { test, expect } from '@playwright/test';

const FAKE = `
const installed = new Set(['stats']), needs = { netmeta: ['meta', 'metafor'], metafor: ['metadat'] };
const load = (code) => { for (const m of code.matchAll(/library\\((\\w+)\\)/g)) if (!installed.has(m[1])) throw new Error("Error in library(" + m[1] + "): there is no package called '" + m[1] + "'"); };
export class WebR {
  async init() {}
  // like webR: a package that the repository lacks gives a warning, not an error
  async installPackages(list) {
    for (const p of [].concat(list)) { window.__asked.push(p); if (!window.__lacking.includes(p)) [p, ...(needs[p] || [])].forEach((q) => installed.add(q)); }
  }
  async evalRVoid(code) { load(code); }
  async evalRBoolean(code) { const m = code.match(/requireNamespace\\(["'](\\w+)["']/); if (!m) throw new Error('unexpected R code: ' + code); return installed.has(m[1]); }
  async evalR(code) {
    load(code);
    const engine = code.includes('library(netmeta)') ? 'netmeta' : 'metafor-pairwise';
    return { toArray: async () => [JSON.stringify({ engine, effects: {}, pscores: {}, league: {}, predict: {}, nodesplit: {}, nStudies: 1, nTreatments: 2 })], destroy: async () => {} };
  }
}`;

async function check(page, lacking) {
  await page.addInitScript((l) => { window.__asked = []; window.__lacking = l; }, lacking);
  await page.route('https://webr.r-wasm.org/**', (r) => r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE }));
  await page.goto('/nma-pro-v2/nma-pro-v8.0.html');
  await page.waitForSelector('#runWebRNetmetaBtn', { state: 'attached', timeout: 60_000 });
  // a fitted two-treatment network, set directly: the full analysis of the page is slow and is not under test here
  await page.evaluate(() => {
    window.runAnalysis = async () => {};
    const rows = [0.2, 0.4].map((yi, i) => ({ name: 'S' + i, treatment1: 'A', treatment2: 'B', yi, vi: 0.04 }));
    Object.assign(window.AppState, { studies: rows, results: { reference: 'A', treatments: ['A', 'B'], processed: rows, tau2: 0, heterogeneity: { I2: 0, Q: 0.5 }, effects: { effects: { B: { estimate: 0.3, se: 0.14, ci_lower: 0, ci_upper: 0.6 } } } } });
  });
  const run = async () => { await page.evaluate(() => document.getElementById('runWebRNetmetaBtn').click()); await expect(page.locator('#runWebRNetmetaBtn')).toHaveText('Validate with R', { timeout: 30_000 }); };
  await run();
  return { out: page.locator('#webr-netmeta-output'), run, asked: () => page.evaluate(() => window.__asked) };
}

test('netmeta: the check finds every package it loads, and installs jsonlite once', async ({ page }) => {
  const c = await check(page, []);
  await expect(c.out).not.toContainText('could not complete validation');
  await expect(c.out).toContainText('Engine: R netmeta');
  await c.run();
  await expect(c.out).toContainText('Engine: R netmeta');
  expect((await c.asked()).filter((p) => p === 'jsonlite')).toHaveLength(1);
});

test('metafor fallback: the check finds every package it loads', async ({ page }) => {
  const c = await check(page, ['netmeta']);
  await expect(c.out).not.toContainText('could not complete validation');
  await expect(c.out).toContainText('Engine: R metafor');
});

test('a package that cannot be installed is named in the message', async ({ page }) => {
  const c = await check(page, ['jsonlite']);
  await expect(c.out).toContainText('could not complete validation');
  await expect(c.out).toContainText("no package called 'jsonlite'");
});
