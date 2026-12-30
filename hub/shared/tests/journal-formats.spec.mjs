/**
 * TIFF and EPS downloads on the older download panels and on the self-contained B1 page.
 * Decoding of the files themselves is covered by plot-export.spec.mjs (TIFF) and chart-export.spec.mjs.
 */
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');

async function grab(page, click) {
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), click()]);
  return { name: file.suggestedFilename(), bytes: readFileSync(await file.path()) };
}
const isTiff = b => (b[0] === 0x49 && b[1] === 0x49 && b[2] === 42) || (b[0] === 0x4d && b[1] === 0x4d && b[3] === 42);
const isEps = b => b.subarray(0, 23).toString('latin1') === '%!PS-Adobe-3.0 EPSF-3.0';

for (const app of ['forest-plot', 'funnel-plot']) {
  test(`${app}: TIFF and EPS buttons download real files`, async ({ page }) => {
    await page.goto(`${BASE}/${app}/index.html`);
    await page.click('#btn-example'); await page.waitForTimeout(800);
    const tiff = await grab(page, () => page.click('#btn-tiff'));
    expect(tiff.name.endsWith('.tif')).toBe(true); expect(isTiff(tiff.bytes)).toBe(true);
    const eps = await grab(page, () => page.click('#btn-eps'));
    expect(eps.name.endsWith('.eps')).toBe(true); expect(isEps(eps.bytes)).toBe(true);
  });
}

for (const app of ['bucher', 'copas', 'hsroc', 'cumulative-subgroup']) {
  test(`${app}: alm-dl panel has TIFF and EPS`, async ({ page }) => {
    await page.goto(`${BASE}/${app}/index.html`);
    for (const s of ['#btn-example', '#btn-run']) { const b = await page.$(s); if (b) await b.click().catch(() => {}); }
    await page.waitForTimeout(1200);
    expect(await page.$$eval('.alm-dl button', els => els.map(e => e.textContent))).toEqual(['PNG', 'SVG', 'PDF', 'TIFF', 'EPS']);
    const tiff = await grab(page, () => page.click('.alm-dl [data-fmt=tiff]'));
    expect(isTiff(tiff.bytes)).toBe(true);
    const eps = await grab(page, () => page.click('.alm-dl [data-fmt=eps]'));
    expect(isEps(eps.bytes)).toBe(true);
  });
}

test('influence: a second "More plots" panel lists the other plots; EPS downloads; undrawn plots are skipped with a note', async ({ page }) => {
  await page.goto(`${BASE}/influence/index.html`);
  for (const s of ['#btn-example', '#btn-run']) { const b = await page.$(s); if (b) await b.click().catch(() => {}); }
  await page.waitForTimeout(1500);
  const more = page.locator('#alm-plot-mount-more');
  expect(await more.locator('input[type=checkbox]').count()).toBe(12);
  await more.getByLabel('Format', { exact: true }).selectOption('eps');
  const eps = await grab(page, () => more.getByRole('button', { name: "Download Cook's distance index plot", exact: true }).click());
  expect(isEps(eps.bytes)).toBe(true);
  await more.getByRole('button', { name: 'Download selected', exact: true }).click();
  await expect(more.getByRole('status')).toContainText('Not drawn, skipped');
});

test('the main panel on influence also offers EPS', async ({ page }) => {
  await page.goto(`${BASE}/influence/index.html`);
  for (const s of ['#btn-example', '#btn-run']) { const b = await page.$(s); if (b) await b.click().catch(() => {}); }
  await page.waitForTimeout(1500);
  const main = page.locator('#alm-plot-mount');
  expect(await main.getByLabel('Format', { exact: true }).locator('option').allTextContents()).toContain('EPS');
});

test('B1 interactive page (one file, strict security rule): TIFF and EPS download, no PDF button', async ({ page }) => {
  await page.goto(`${BASE}/paper-interactive/b1-rosiglitazone/index.html`);
  await page.waitForTimeout(1200);
  expect(await page.$$eval('.alm-xbar button', e => e.map(x => x.textContent))).toEqual(['SVG', 'PNG', 'TIFF', 'EPS', 'JPG']);
  expect(isTiff((await grab(page, () => page.click('.alm-xbar [data-xfmt=tiff]'))).bytes)).toBe(true);
  expect(isEps((await grab(page, () => page.click('.alm-xbar [data-xfmt=eps]'))).bytes)).toBe(true);
});

test('gosh: density, split and labelled plots download once drawn', async ({ page }) => {
  await page.goto(`${BASE}/gosh/index.html`);
  await page.click('#btn-run'); await page.waitForTimeout(1500);
  await page.$$eval('details', d => d.forEach(x => { x.open = true; }));
  for (const s of ['p32', 'p33', 'p34']) { await page.click(`#${s}-run`); await expect(page.locator(`#${s}-plot${s === 'p34' ? '' : 's'} svg, svg#${s}-plot`).first()).toBeVisible(); }
  const more = page.locator('#alm-plot-mount-more');
  await more.getByLabel('Format', { exact: true }).selectOption('svg');
  for (const name of ['Density of subset estimates', 'Density of subset heterogeneity', 'Estimates split by study', 'Heterogeneity split by study', 'GOSH scatter with chosen axis labels']) {
    const f = await grab(page, () => more.getByRole('button', { name: 'Download ' + name, exact: true }).click());
    const svg = f.bytes.toString();
    expect(svg).toMatch(/<(polyline|circle)\b/); expect((svg.match(/<text\b/g) || []).length).toBeGreaterThanOrEqual(5);
  }
});

// The second download panel must not change what a saved draft holds: its fields are not saved, and the first panel keeps the ids
// (alm-plot-1-...) that older drafts use as keys.
for (const app of ['gosh', 'influence', 'limit-ma', 'meta-regression']) test(`the second download panel stays out of saved drafts: ${app}`, async ({ page }) => {
  await page.goto(BASE + '/' + app + '/index.html', { waitUntil: 'load' });
  await page.waitForSelector('#alm-plot-mount-more fieldset');
  expect(await page.locator('#alm-plot-mount select').first().getAttribute('id')).toBe('alm-plot-1-format');
  await page.evaluate(() => { localStorage.clear(); document.querySelector('textarea').dispatchEvent(new Event('input', { bubbles: true })); });
  const keys = () => page.evaluate(k => Object.keys((JSON.parse(localStorage.getItem('alm-autosave:' + k) || '{}').values) || {}), app);
  await expect.poll(async () => (await keys()).length, { timeout: 10000 }).toBeGreaterThan(0);
  expect((await keys()).filter(k => k.startsWith('alm-plot-') && !k.startsWith('alm-plot-1-'))).toEqual([]);
  const numbered = await page.evaluate(() => document.querySelectorAll('#alm-plot-mount-more [data-autosave-index]').length);
  expect(numbered).toBe(0);
});
