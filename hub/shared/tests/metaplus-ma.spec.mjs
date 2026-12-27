// metaplus-ma page in the browser: the numbers on screen equal CRAN metaplus (saved R reference,
// metaplus-ma/validate/metaplus-reference.json), bad input is refused with the line named, moderators and
// decimal commas are read, the seeded outlier test repeats, results go stale when inputs change, the downloads
// carry the same numbers, and the page does not scroll sideways on a phone.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ref = JSON.parse(readFileSync(new URL('../../../metaplus-ma/validate/metaplus-reference.json', import.meta.url), 'utf8'));
const R = (c, random) => ref.fits.find(f => f.case === c && f.random === random);
const close = (a, b, tol) => expect(Math.abs(a - b)).toBeLessThan(tol);
const fmt = x => { const a = Math.abs(x); if (x === 0) return '0'; const d = Math.max(0, 3 - Math.floor(Math.log10(a))); return x.toFixed(Math.min(d, 12)); };

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/frame-ancestors/.test(m.text())) errors.push(m.text()); });
  await page.goto('/metaplus-ma/index.html');
  await expect(page.locator('#tbl-main')).toBeVisible();
  return errors;
}
const state = page => page.evaluate(() => { const l = window.__almMetaplus; if (!l) return null;
  const m = l.res.model; return { rows: l.res.rows, par: m.par, ll: m.ll, AIC: m.AIC, BIC: m.BIC, outlier: l.res.outlierProb, boot: l.boot, random: l.inp.random }; });
const run = async page => { await page.locator('#btn-run').click(); await expect(page.locator('#analysis-status')).toBeVisible({ timeout: 90000 }); };

test('the mixture of the built-in example equals metaplus: estimate, profile interval, p, logLik, outlier probabilities', async ({ page }) => {
  const errors = await open(page);
  const r = R('out1', 'mixture'), s = await state(page);
  expect(s.random).toBe('mixture');
  close(s.ll, r.ll, 1e-7);
  close(s.rows[0].est, r.results[0], 2e-4); close(s.rows[0].p, r.results[3], 1e-4);
  close(s.rows[0].lb, r.results[1], 2e-3); close(s.rows[0].ub, r.results[2], 2e-3); // R's interval comes from a coarse grid
  close(s.AIC, r.AIC, 1e-7); close(s.BIC, r.BIC, 1e-7);
  r.outlier.forEach((v, i) => close(s.outlier[i], v, 2e-3));
  await expect(page.locator('#tbl-main tbody tr').nth(0)).toContainText(fmt(s.rows[0].est));
  await expect(page.locator('#tbl-fit')).toContainText('mixture of two normals');
  await expect(page.locator('#tbl-studies tbody tr')).toHaveCount(8);
  await expect(page.locator('#tbl-studies tbody tr').nth(5)).toContainText('1.0000'); // Study F is an outlier with probability ~1
  await expect(page.locator('#plot svg')).toBeVisible();
  expect(errors).toEqual([]);
});

test('normal and t-distribution equal metaplus on the same data', async ({ page }) => {
  await open(page);
  await page.locator('#f-random').selectOption('normal'); await run(page);
  let r = R('out1', 'normal'), s = await state(page);
  close(s.ll, r.ll, 1e-7); close(s.rows[0].est, r.results[0], 1e-5); close(s.rows[0].p, r.results[3], 1e-4);
  close(s.par[1], r.coef[1], 1e-4);
  await expect(page.locator('#tbl-fit tbody tr')).toHaveCount(1);
  await page.locator('#f-random').selectOption('t-dist'); await run(page);
  r = R('out1', 't-dist'); s = await state(page);
  close(s.ll, r.ll, 1e-7); close(s.rows[0].est, r.results[0], 1e-4); close(s.rows[0].p, r.results[3], 1e-4);
  close(s.par[2], r.coef[2], 1e-3 * r.coef[2]);                       // 1/df
  await expect(page.locator('#tbl-var')).toContainText('Degrees of freedom of the t');
  await expect(page.locator('#tbl-fit tbody tr')).toHaveCount(2);
  await expect(page.locator('#vs-normal')).toContainText('Likelihood-ratio statistic against the normal model');
});

test('BCG vaccine with a moderator: intercept and slope with profile intervals, normal model equals metaplus', async ({ page }) => {
  await open(page);
  await page.locator('#f-example').selectOption('bcgmod');
  await expect(page.locator('#analysis-status')).toBeVisible({ timeout: 90000 });
  await page.locator('#f-random').selectOption('normal'); await run(page);
  const r = R('mod2', 'normal'), s = await state(page);
  expect(s.rows.length).toBe(2);
  close(s.ll, r.ll, 1e-7);
  close(s.rows[0].est, r.results[0], 1e-4);                  // intercept; R rows: muhat, tau2, ablat
  close(s.rows[1].est, r.results[8], 1e-4); close(s.rows[1].p, r.results[11], 2e-3);
  await expect(page.locator('#tbl-main tbody tr')).toHaveCount(2);
  await expect(page.locator('#tbl-main')).toContainText('ablat');
});

test('the outlier test repeats for the same seed, uses a changed seed, and rejects an invalid seed', async ({ page }) => {
  test.setTimeout(120000);
  await open(page);
  await page.locator('#f-boot').selectOption('99');
  const go = async () => { await page.locator('#btn-boot').click(); await expect(page.locator('#boot-result')).toContainText('bootstrap p =', { timeout: 100000 }); return await page.locator('#boot-result').innerText(); };
  const a = await go(); const b = await go();
  expect(a).toBe(b);
  const s = await state(page);
  expect(s.boot.R).toBe(99); close(s.boot.observed, 2 * (R('out1', 'mixture').ll - R('out1', 'normal').ll), 1e-6);
  expect(s.boot.p).toBeLessThan(0.1);                      // one extreme study among eight is flagged
  await page.locator('#f-seed').fill('2'); await go();
  const changed = await state(page);
  expect(changed.boot.seed).toBe(2);
  expect(changed.boot.observed).toBe(s.boot.observed);
  await page.locator('#f-seed').fill('abc'); await page.locator('#btn-boot').click();
  await expect(page.locator('#boot-result')).toHaveText('The seed must be a whole number.');
  expect((await state(page)).boot).toEqual(changed.boot);
});

test('adversarial mixture reaches the narrow-component mode and reports its inference', async ({ page }) => {
  await open(page);
  const y = [-.829, -.298, 1.322, .619, .46, 1.759, -1.016, -1.174, -1.662, 1.731, .36, 1.672, 2.482];
  const se = [.149, .066, .042, .268, .172, .064, .258, .109, .088, .751, .028, 1.373, .211];
  await page.locator('#f-data').fill(['study,yi,sei', ...y.map((v, i) => `Synthetic ${i + 1},${v},${se[i]}`)].join('\n'));
  await run(page);
  const s = await state(page);
  close(s.ll, -20.146720, 1e-6);
  close(s.rows[0].p, .045048, 1e-6);
  close(s.rows[0].lb, .036819, 1e-6);
  close(s.rows[0].ub, .634212, 1e-6);
  await expect(page.locator('#vs-normal')).toContainText('3.163');
});

test('coincident components do not classify studies in either measurement unit', async ({ page }) => {
  await open(page);
  for (const scale of [1, 10]) {
    await page.locator('#f-data').fill(['study,yi,sei', ...[-1, 1, -1, 1, -1, 1, -1, 1]
      .map((v, i) => `Synthetic ${i + 1},${v * scale},${.5 * scale}`)].join('\n'));
    await run(page);
    expect((await state(page)).outlier).toBeNull();
    await expect(page.locator('#result')).toContainText('components coincide');
    await expect(page.locator('#tbl-var')).toContainText('not identifiable');
    await expect(page.locator('#tbl-studies')).not.toContainText('Outlier probability');
    await expect(page.locator('#plot svg rect[fill="none"]')).toHaveCount(0);
    await expect(page.locator('#plot svg rect[fill="currentColor"]')).toHaveCount(8);
  }
});

test('bad input is refused with the line named; nothing is analysed', async ({ page }) => {
  await open(page);
  const data = page.locator('#f-data'), issues = page.locator('#input-issues');
  await data.fill('study,yi,sei\nA,0.5,0.2\nB,0.4,-0.1\nA,0.3,0.2\nC,0.2,0\nD,0.1,0.2\nE,0.1,0.2\nF,0.2,0.2\nG,0.4,0.2');
  await page.locator('#btn-run').click();
  await expect(issues).toContainText('line 3 (B): the standard error must be above 0');
  await expect(issues).toContainText('line 4: the label "A" is used twice (line 2)');
  await expect(issues).toContainText('line 5 (C): the standard error must be above 0');
  await expect(page.locator('#tbl-main')).toHaveCount(0);
  await expect(page.locator('#btn-csv')).toBeDisabled();
  expect(await state(page)).toBeNull();
  await data.fill('study,yi,sei\nA,0.5,0.2\nB,0.4,0.1\nC,0.2,0.3');
  await page.locator('#btn-run').click();
  await expect(issues).toContainText('Only 3 studies');
  await data.fill('study,yi,sei,x\nA,0.5,0.2,1\nB,0.4,0.1,1\nC,0.2,0.3,1\nD,0.1,0.2,1\nE,0.3,0.2,1\nF,0.3,0.25,1\nG,0.1,0.2,1\nH,0.4,0.3,1');
  await page.locator('#btn-run').click();
  await expect(issues).toContainText('moderator "x" is the same in every study');
  await data.fill('study,yi,sei\nA,abc,0.2');
  await page.locator('#btn-run').click({ force: true });
  await expect(issues).toContainText('line 2');
});

test('semicolons with decimal commas are read like the comma-separated table', async ({ page }) => {
  await open(page);
  const text = (await page.locator('#f-data').inputValue()).trim().split('\n').map((l, i) => { const f = l.split(','); return i ? [f[0], f[1].replace('.', ','), f[2].replace('.', ',')].join(';') : f.join(';'); }).join('\n');
  await page.locator('#f-data').fill(text); await run(page);
  await expect(page.locator('#result')).toContainText('read with a decimal comma');
  const s = await state(page), r = R('out1', 'mixture');
  close(s.ll, r.ll, 1e-7);
});

test('downloads carry the numbers on screen and switch off when the inputs change', async ({ page }) => {
  await open(page);
  const s = await state(page);
  const csv = await page.evaluate(() => window.__almMetaplusExports.csv());
  const lines = csv.trim().split('\r\n');
  expect(lines[0].split(',').slice(0, 5)).toEqual(['section', 'term', 'estimate', 'lower', 'upper']);
  expect(lines[1].split(',')[2]).toBe(String(s.rows[0].est));
  expect(lines.some(l => l.startsWith('variance,outlier_probability'))).toBe(true);
  expect(lines.filter(l => l.startsWith('study,')).length).toBe(8);
  const rs = await page.evaluate(() => window.__almMetaplusExports.rScript());
  expect(rs).toContain('library(metaplus)'); expect(rs).toContain('random = "mixture"'); expect(rs).toContain('outlierProbsMeta(fit)'); expect(rs).toContain('testOutliersMeta(fit');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-json').click()]);
  expect(dl.suggestedFilename()).toBe('metaplus-results.json');
  await page.locator('#f-level').selectOption('0.9');
  await expect(page.locator('#btn-csv')).toBeDisabled();
  await expect(page.locator('#analysis-stale')).toBeVisible();
  await run(page);
  await expect(page.locator('#tbl-main')).toContainText('90% interval');
  await expect(page.locator('#btn-csv')).toBeEnabled();
});

test('controls have accessible names and the page does not scroll sideways at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  for (const id of ['f-data', 'f-random', 'f-level', 'f-example', 'f-boot', 'f-seed']) expect(await page.locator(`label[for="${id}"]`).count(), id).toBeGreaterThan(0);
  const out = await page.evaluate(() => [...document.querySelectorAll('select, input, textarea, button, .tablewrap, svg, .panel, .toolbar, .msg')]
    .filter(el => !el.closest('#plot') && el.getBoundingClientRect().right > window.innerWidth + 0.5).map(el => el.id || String(el.className.baseVal ?? el.className) || el.tagName)); // the chart scrolls inside its own box
  expect(out).toEqual([]);
  const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth }));
  expect(w.doc).toBeLessThanOrEqual(w.win);
  await expect(page.locator('#plot svg')).toHaveAttribute('role', 'img');
});

test('pc2 round 2: the forest heading and study bars follow the chosen level, the intercept is named, a decimal-comma moderator is read with semicolons', async ({ page }) => {
  await open(page);
  await page.locator('#f-random').selectOption('normal');
  await page.locator('#f-level').selectOption('0.9');
  await run(page);
  await expect(page.locator('#plot svg')).toContainText('Estimate with 90% interval');
  // first study bar = estimate +/- z se (se = 0.20 in the built-in example); read z from the drawing
  const z = await page.evaluate(() => {
    const svg = document.querySelector('#plot svg'), ticks = [...svg.querySelectorAll('text[text-anchor="middle"]')];
    const t0 = ticks[0], t5 = ticks[ticks.length - 1];
    const scale = (parseFloat(t5.getAttribute('x')) - parseFloat(t0.getAttribute('x'))) / (parseFloat(t5.textContent) - parseFloat(t0.textContent));
    const ln = svg.querySelectorAll('line[stroke-width="1.4"]')[0];
    return (parseFloat(ln.getAttribute('x2')) - parseFloat(ln.getAttribute('x1'))) / scale / (2 * 0.2);
  });
  expect(Math.abs(z - 1.6448536269514722)).toBeLessThan(0.03);
  // semicolons, the moderator has a decimal comma but yi and sei do not
  const rows = ['a;0.1;0.2;1,5', 'b;0.3;0.15;2,5', 'c;0.5;0.25;3,5', 'd;-0.2;0.3;4,5', 'e;0.45;0.2;5,5', 'f;0.25;0.18;6,5', 'g;0.35;0.22;7,5', 'h;0.2;0.2;8,5'];
  await page.locator('#f-data').fill(['study;yi;sei;x', ...rows].join('\n'));
  await run(page);
  await expect(page.locator('#input-issues .msg.err')).toHaveCount(0);
  await expect(page.locator('#plot svg')).toContainText('Intercept (normal)');
  await expect(page.locator('#plot svg')).not.toContainText('Mean (normal)');
});

test('pc2 round 5: identical moderators and an "sd" column are refused; R names are safe and unique; seed 0 is kept', async ({ page }) => {
  await open(page);
  const data = ['study,yi,sei,m1,m2', 'a,0.1,0.2,1,1', 'b,0.3,0.15,2,2', 'c,0.5,0.25,3,3', 'd,-0.2,0.3,4,4', 'e,0.45,0.2,5,5', 'f,0.25,0.18,6,6', 'g,0.35,0.22,7,7', 'h,0.2,0.2,8,8'];
  await page.locator('#f-random').selectOption('normal');
  await page.locator('#f-data').fill(data.join('\n'));
  await page.locator('#btn-run').click();
  await expect(page.locator('#input-issues')).toContainText(/m1.*m2|m2.*m1/);
  await expect(page.locator('#input-issues')).toContainText(/same|identical|collinear|duplicate/i);
  // a proportional / affine copy is refused too
  await page.locator('#f-data').fill(data.map((l, i) => i === 0 ? l : l.replace(/,(\d)$/, (m, d) => ',' + (2 * +d + 1))).join('\n'));
  await page.locator('#btn-run').click();
  await expect(page.locator('#input-issues')).toContainText(/m1.*m2|m2.*m1/);
  // "sd" is not a standard error
  await page.locator('#f-data').fill(['study,yi,sd', 'a,0.1,0.2', 'b,0.3,0.15', 'c,0.5,0.25', 'd,-0.2,0.3', 'e,0.45,0.2', 'f,0.25,0.18', 'g,0.35,0.22', 'h,0.2,0.2'].join('\n'));
  await page.locator('#btn-run').click();
  await expect(page.locator('#input-issues')).toContainText(/sd/);
  await expect(page.locator('#plot svg')).toHaveCount(0);
  // moderator names that are not safe names in R
  const rows = ['a,0.1,0.2,1,5', 'b,0.3,0.15,2,3', 'c,0.5,0.25,3,9', 'd,-0.2,0.3,4,1', 'e,0.45,0.2,5,7', 'f,0.25,0.18,6,2', 'g,0.35,0.22,7,8', 'h,0.2,0.2,8,4'];
  await page.locator('#f-data').fill(['study,yi,sei,if,2020', ...rows].join('\n'));
  await run(page);
  const code = await page.evaluate(() => window.__almMetaplusExports.rScript());
  expect(code).not.toMatch(/^\s+if\s*=/m);
  expect(code).not.toMatch(/^\s+2020\s*=/m);
  expect(code).toContain('X2020');
  expect(code).toMatch(/if\./);
  // two names that map to the same R name stay distinct
  await page.locator('#f-data').fill(['study,yi,sei,a b,a.b', ...rows].join('\n'));
  await run(page);
  const code2 = await page.evaluate(() => window.__almMetaplusExports.rScript());
  const defs = [...code2.matchAll(/^\s+([A-Za-z.][A-Za-z0-9._]*) = c\(/gm)].map(m => m[1]).filter(n => !['study', 'yi', 'sei'].includes(n));
  expect(new Set(defs).size).toBe(2);
});
