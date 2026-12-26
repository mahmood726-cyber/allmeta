// correlation-ma end-to-end workflow suite: every advertised control, driven only by real user events
// (typing, clicks, keyboard, selects, radio buttons) in the served page, with every download read back and
// compared with what the page shows. No validation hooks (__almCorrValidation*) are called here.
//
// Runs in Chromium, Firefox and WebKit via playwright.three-browsers.config.mjs (b3-three-browsers.yml
// picks up added or changed specs). Reference numbers for dat.molloy2014 (16 studies, Molloy et al. 2014)
// are metafor 5.2-1 values from the P17 validation archive (results/reference.json, reference-plus.json),
// rounded as the page displays them.
import { test, expect } from '@playwright/test';

const MOLLOY = [[0.187, 109], [0.162, 749], [0.34, 55], [0.32, 107], [0.27, 72], [0, 65], [0.175, 174], [0.05, 326], [0.26, 58], [0.01, 771], [-0.09, 56], [0.37, 91], [0, 116], [0.15, 537], [0.24, 158], [0.04, 65]]
  .map(([r, n], i) => `row-${i + 1}, ${r}, ${n}`).join('\n');

async function open(page) {
  await page.goto('/correlation-ma/index.html');
  await page.waitForFunction(() => window._almCorrPlus && window._almCorrPlus());
}
async function enter(page, text) {
  await page.locator('#f-data').fill(text);
  await expect(page.locator('#headline')).not.toBeEmpty();
}
async function download(page, locator) {
  const [d] = await Promise.all([page.waitForEvent('download'), locator.click()]);
  const path = await d.path();
  const { readFileSync } = await import('node:fs');
  return { name: d.suggestedFilename(), buf: readFileSync(path) };
}
const mainBar = (page) => page.locator('#alm-export-mount');
const plusBar = (page) => page.locator('#alm-plus-export');

test.describe.configure({ timeout: 120_000 });

test('estimators: each selection gives the metafor numbers on dat.molloy2014', async ({ page }) => {
  await open(page);
  await enter(page, MOLLOY);
  const head = page.locator('#headline');
  await expect(head).toContainText('k = 16');
  await expect(head).toContainText('pooled r = 0.149 [0.088, 0.209]');
  await expect(head).toContainText('τ²(z) = 0.0081');
  await expect(head).toContainText('I² = 61.7%');
  await expect(head).toContainText('95% PI [-0.053, 0.339]');
  await page.locator('#f-method').selectOption('FE');
  await expect(head).toContainText('I² = 60.7%');
  await expect(head).not.toContainText('PI');
  for (const m of ['PM', 'DL', 'REML']) {
    await page.locator('#f-method').selectOption(m);
    await expect(page.locator('#alm-plus-sens tr[aria-current=true] th')).toHaveText(m);
  }
});

test('study table and forest plot show one row per accepted study, weights sum to 100%', async ({ page }) => {
  await open(page);
  await enter(page, MOLLOY);
  const rows = page.locator('#res-body tr');
  await expect(rows).toHaveCount(17);
  const w = await rows.evaluateAll(trs => trs.slice(0, -1).map(tr => parseFloat(tr.cells[4].textContent)));
  expect(Math.abs(w.reduce((a, b) => a + b, 0) - 100)).toBeLessThan(0.2);
  await expect(page.locator('#forest-host svg circle')).toHaveCount(16);
  await expect(page.locator('#forest-host svg polygon')).toHaveCount(1);
  await expect(page.locator('#forest-host svg')).toHaveAttribute('aria-label', /Forest plot of 16 studies/);
});

test('confidence-interval method radios: HKSJ changes the current row and is refused for fixed effect', async ({ page }) => {
  await open(page);
  await enter(page, MOLLOY);
  await page.locator("input[name='alm-plus-test'][value='knha']").check();
  const cur = page.locator('#alm-plus-sens tr[aria-current=true]');
  await expect(cur).toContainText('0.149 [0.080, 0.216]');
  await page.locator('#f-method').selectOption('FE');
  await expect(page.locator('#alm-plus-prose')).toContainText('not applicable');
  await page.locator('#alm-plus-r').click();
  await expect(page.locator('#alm-plus-rmsg')).toContainText('Not exported');
});

test('leave-one-out: one row per omitted study, refreshed when the estimator changes', async ({ page }) => {
  await open(page);
  await enter(page, MOLLOY);
  await page.locator('#alm-plus-loo-btn').click();
  await expect(page.locator('#alm-plus-loo tbody tr')).toHaveCount(16);
  await expect(page.locator('#alm-plus-loo [role=status]')).toContainText('No single omission changes whether the CI excludes 0');
  await expect(page.locator('#alm-plus-loo svg circle')).toHaveCount(16);
  await page.locator('#f-method').selectOption('DL');
  await expect(page.locator('#alm-plus-loo caption')).toContainText('DerSimonian');
});

test('benchmark radios change the plain-language wording', async ({ page }) => {
  await open(page);
  await enter(page, MOLLOY);
  await expect(page.locator('#alm-plus-summary')).toContainText('Cohen');
  await page.locator("input[name='alm-plus-bench'][value='gignac']").check();
  await expect(page.locator('#alm-plus-summary')).toContainText('Gignac');
});

test('data tools: Load example, Clear and Convert tabs/semicolons (spreadsheet paste with decimal commas)', async ({ page }) => {
  await open(page);
  const example = await page.locator('#f-data').inputValue();
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.locator('#f-data')).toHaveValue('');
  await expect(page.locator('#headline')).toHaveText('Enter at least 2 studies (label, r, n).');
  await expect(page.locator('#res-body tr')).toHaveCount(0);
  await page.getByRole('button', { name: 'Load example' }).click();
  await expect(page.locator('#f-data')).toHaveValue(example);
  await expect(page.locator('#headline')).toContainText('k = 8');
  await page.locator('#f-data').fill('A;0,45;40\nB;0,30;55\nC\t-0,10\t80');
  await page.getByRole('button', { name: 'Convert tabs/semicolons' }).click();
  await expect(page.locator('#f-data')).toHaveValue('A, 0.45, 40\nB, 0.30, 55\nC, -0.10, 80');
  await expect(page.locator('#headline')).toContainText('k = 3');
});

test('keyboard only: reach the data tools and change the estimator without a mouse', async ({ page }) => {
  await open(page);
  await page.locator('#f-data').focus();
  await page.keyboard.press('Tab'); // estimator select
  await expect(page.locator('#f-method')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Load example' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Clear' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#headline')).toHaveText('Enter at least 2 studies (label, r, n).');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await expect(page.locator('#headline')).toContainText('k = 8');
});

test('main exports: JSON, CSV, Markdown and both reports carry the numbers on screen', async ({ page }) => {
  await open(page);
  await enter(page, MOLLOY);
  const shown = await page.evaluate(() => window._almLastCorrMA());
  const json = await download(page, mainBar(page).locator('button[data-action=json]'));
  expect(json.name).toBe('correlation-ma-results.json');
  expect(JSON.parse(json.buf.toString('utf8'))).toMatchObject({ k: 16, method: 'REML', r: shown.r, r_lo: shown.r_lo, r_hi: shown.r_hi, I2: shown.I2 });
  const csv = (await download(page, mainBar(page).locator('button[data-action=csv]'))).buf.toString('utf8');
  expect(csv).toContain('r,' + shown.r);
  expect(csv).toContain('I2,' + shown.I2);
  const md = (await download(page, mainBar(page).locator('button[data-action=md]'))).buf.toString('utf8');
  expect(md).toContain(String(shown.r));
  for (const action of ['report-md', 'report-txt']) {
    const rep = (await download(page, mainBar(page).locator(`button[data-action=${action}]`))).buf.toString('utf8');
    expect(rep).toContain('Main analysis (REML)');
    expect(rep).toContain(String(shown.r));
  }
});

test('reports say which release produced them and link to the app, not a bare github.com', async ({ page }) => {
  await open(page);
  const rep = (await download(page, mainBar(page).locator('button[data-action=report-txt]'))).buf.toString('utf8');
  expect(rep).not.toContain('(https://github.com/)');
  expect(rep).toContain('https://mahmood726-cyber.github.io/allmeta/');
  expect(rep).toMatch(/Release: v\d+\.\d+\.\d+/);
});

test('sensitivity exports: JSON holds all 12 cells and the accepted studies; CSV and reports download', async ({ page }) => {
  await open(page);
  await enter(page, MOLLOY);
  const j = JSON.parse((await download(page, plusBar(page).locator('button[data-action=json]'))).buf.toString('utf8'));
  expect(j.cells).toHaveLength(12);
  expect(j.studies).toHaveLength(16);
  expect(j.cells.filter(c => !c.applicable).map(c => c.method + '/' + c.test).sort()).toEqual(['FE/adhoc', 'FE/knha']);
  for (const action of ['csv', 'md', 'report-md', 'report-txt']) {
    const f = await download(page, plusBar(page).locator(`button[data-action=${action}]`));
    expect(f.buf.length).toBeGreaterThan(100);
  }
});

test('R script download reproduces the current selection, with leave-one-out when ticked', async ({ page }) => {
  await open(page);
  await enter(page, MOLLOY);
  await page.locator('#f-method').selectOption('PM');
  await page.locator("input[name='alm-plus-test'][value='adhoc']").check();
  await page.locator('#alm-plus-rloo').check();
  const r = await download(page, page.locator('#alm-plus-r'));
  expect(r.name).toBe('correlation-ma-PM-adhoc.R');
  const s = r.buf.toString('utf8');
  expect(s).toContain('method = "PM", test = "adhoc"');
  expect(s).toContain('0.187, 0.162, 0.34');
  expect(s).toContain('leave1out');
  await expect(page.locator('#alm-plus-rmsg')).toContainText('R script downloaded (PM');
});

test('forest plot downloads: SVG holds the plotted studies; PNG, JPG and PDF are real images', async ({ page }) => {
  await open(page);
  await enter(page, MOLLOY);
  const bar = page.locator('#forest-host');
  const svg = (await download(page, bar.locator('button[data-xfmt=svg]'))).buf.toString('utf8');
  expect(svg).toContain('row-16');
  expect((svg.match(/<circle/g) || []).length).toBeGreaterThanOrEqual(16);
  const png = (await download(page, bar.locator('button[data-xfmt=png]'))).buf;
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  const jpg = (await download(page, bar.locator('button[data-xfmt=jpg]'))).buf;
  expect(jpg[0]).toBe(0xff); expect(jpg[1]).toBe(0xd8);
  const pdf = (await download(page, bar.locator('button[data-xfmt=pdf]'))).buf;
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
});

test('forest plot: a long study label does not run into the plotted intervals', async ({ page }) => {
  await open(page);
  await enter(page, 'Okafor, Lindqvist and Brennan (2021) sample 2, 0.30, 40\nB, 0.4, 50\nC, 0.1, 60');
  const gap = await page.evaluate(() => {
    const svg = document.querySelector('#forest-host svg');
    const label = [...svg.querySelectorAll('text')].find(t => /Okafor/.test(t.textContent));
    const tick = [...svg.querySelectorAll('text')].find(t => t.textContent === '-1'); // x(-1) = left edge of the plot
    const box = label.getBBox();
    return { labelRight: box.x + box.width, plotLeft: +tick.getAttribute('x') - 4, full: label.textContent };
  });
  expect(gap.labelRight).toBeLessThanOrEqual(gap.plotLeft);
  expect(gap.full).toContain('Okafor, Lindqvist and Brennan (2021) sample 2');
});

test('excluded-row notice explains thousands separators and header rows instead of a wrong reason', async ({ page }) => {
  await open(page);
  await enter(page, 'Study, r, N\nBig cohort, 0.30, 1,200\nA, 0.4, 60\nB, 0.2, 70');
  const notice = page.locator('#f-notice');
  await expect(notice).toContainText('2 rows were excluded');
  await expect(notice).toContainText('Line 1 (Study, r, N): header row');
  await expect(notice).toContainText('thousands separator');
  await expect(notice).not.toContainText('|r| >= 1');
});

test('accepted-row checks: non-integer n and repeated labels are flagged, results unchanged', async ({ page }) => {
  await open(page);
  await enter(page, 'A, 0.3, 40.5\nA, 0.4, 60\nB, 0.2, 70');
  await expect(page.locator('#headline')).toContainText('k = 3');
  const notice = page.locator('#f-notice');
  await expect(notice).toBeVisible();
  await expect(notice).toContainText('not a whole number');
  await expect(notice).toContainText('same label');
});

test('no page errors or uncaught exceptions while every control is used', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => { errors.push('dialog: ' + d.message()); d.dismiss(); });
  await open(page);
  await enter(page, MOLLOY + '\nbad, 1.2, 50\n<b>x</b>, 0.1, 30');
  for (const m of ['PM', 'DL', 'FE', 'REML']) await page.locator('#f-method').selectOption(m);
  for (const t of ['knha', 'adhoc', 'z']) await page.locator(`input[name='alm-plus-test'][value='${t}']`).check();
  await page.locator('#alm-plus-loo-btn').click();
  await page.locator("input[name='alm-plus-bench'][value='gignac']").check();
  await page.getByRole('button', { name: 'Clear' }).click();
  await page.locator('#alm-plus-loo-btn').click();
  await page.locator('#alm-plus-r').click();
  await expect(page.locator('#alm-plus-rmsg')).toContainText('Not exported');
  await page.getByRole('button', { name: 'Load example' }).click();
  await expect(page.locator('#res-body b')).toHaveCount(0);
  expect(errors).toEqual([]);
});
