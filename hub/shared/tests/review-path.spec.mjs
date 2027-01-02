// One review through the real pages: paste once, run the plan, open every separate page with the data in it, come back.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const BASE = process.env.ALM_BASE_URL || 'http://localhost:8088';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const { zipRead } = createRequire(import.meta.url)(path.join(root, 'shared/repro-bundle.js'));
const BCG = ['study,year,region,latitude,events_treatment,n_treatment,events_control,n_control', '"Aronson, 1948",1948,N,44,4,123,11,139', 'Ferguson,1949,N,55,6,306,29,303', 'Rosenthal,1960,N,42,3,231,11,220', 'Hart,1977,N,52,62,13598,248,12867', 'Frimodt,1973,S,13,33,5069,47,5808', 'Stein,1953,N,44,180,1541,372,1451', 'Vandiviere,1973,S,19,8,2545,10,629', 'TPT,1980,S,13,505,88391,499,88391', 'Coetzee,1968,S,27,29,7499,45,7277', 'Rosenthal B,1961,N,42,17,1716,65,1665', 'Comstock,1974,S,18,186,50634,141,27338', 'Comstock B,1969,S,33,5,2498,3,2341', 'Comstock C,1976,S,33,27,16913,29,17854'].join('\n');
const CONT = 'study,mean_treatment,sd_treatment,n_treatment,mean_control,sd_control,n_control\nA,12.1,4.2,40,14.6,4.5,42\nB,10.4,3.9,55,12.0,4.1,53\nC,11.8,5.0,30,13.1,4.8,31\nD,9.9,4.4,72,12.2,4.0,70';
const DTA = 'study,TP,FP,FN,TN\nS1,45,8,5,92\nS2,30,6,9,70\nS3,22,4,3,61\nS4,51,9,12,88\nS5,38,7,6,80';

function watch(page) { const errs = []; page.on('pageerror', (e) => errs.push(page.url() + ' ' + e.message)); return errs; }
async function run(page, data, name) {
  await page.goto(BASE + '/analyse-my-data/'); await page.fill('#data', data); if (name) await page.fill('#outcome-name', name);
  await page.click('#go-plan'); await page.click('#plan-run'); await expect(page.locator('#next a').first()).toBeVisible();
  return page.$$eval('#next a', (a) => a.map((x) => ({ href: x.href, page: x.pathname.split('/').slice(-2)[0], by: new URL(x.href).searchParams.get('by') })));
}
async function open(context, link) { const p = await context.newPage(), errs = watch(p); await p.goto(link.href); await expect(p.locator('#alm-review-bar')).toContainText('Loaded from your review'); return { p, errs }; }

test('events and totals: every page offered opens with the studies in it and no page error', async ({ page, context }) => {
  test.setTimeout(120000); const errs = watch(page), links = await run(page, BCG, 'Tuberculosis'); expect(links.length).toBeGreaterThanOrEqual(18);
  const box = '#f-data, #src, #data';
  for (const l of links) {
    const { p, errs: e } = await open(context, l); await expect(p.locator('#alm-review-bar')).toContainText('Tuberculosis, 13 studies');
    if (l.page === 'HTA') { await expect(p.locator('#pm-ratio')).toHaveValue(/^0\.4/); await expect(p.locator('#pm-k')).toHaveValue('13'); }
    else if (l.page === 'rob') await expect(p.locator('body')).toContainText('Comstock C');
    else if (l.page === 'grade-sof') await expect(p.locator('table.sof')).toContainText('Tuberculosis');
    else if (l.page === 'etd') { await expect(p.locator('#t-out tbody tr')).toHaveCount(1); await expect(p.locator('#t-out').getByLabel('Outcome name')).toHaveValue('Tuberculosis'); await expect(p.locator('#t-out').getByLabel('Ratio type')).toHaveValue('OR'); }
    else expect((await p.locator(box).first().inputValue()).trim().split('\n').filter((x) => !/^label,|^study,/.test(x)), l.page).toHaveLength(13);
    await expect(p.locator('#alm-review-bar a').first()).toHaveAttribute('href', /analyse-my-data\/\?review=/); expect(e, l.page).toEqual([]); await p.close();
  }
  expect(errs).toEqual([]);
});

test('pages with the same method show the plan\'s own numbers', async ({ page, context }) => {
  const links = await run(page, BCG, 'Tuberculosis'), at = (n, by) => links.find((l) => l.page === n && (!by || l.by === by));
  await expect(page.locator('#plan-results')).toContainText('Pooled OR 0.475 (0.316 to 0.713)'); // log: -0.745 (-1.152 to -0.338); metafor REML with Knapp-Hartung
  let o = await open(context, at('heterogeneity')); await expect(o.p.locator('body')).toContainText('-0.745 [-1.152, -0.338]'); await o.p.close();
  o = await open(context, at('influence')); await expect(o.p.locator('body')).toContainText('-0.7452'); await o.p.close();
  o = await open(context, at('copas')); await expect(o.p.locator('body')).toContainText('-0.7452', { timeout: 20000 }); await o.p.close();
  o = await open(context, at('meta-regression', 'latitude')); await expect(o.p.locator('#f-modlabel')).toHaveValue('latitude'); await o.p.close();
  o = await open(context, at('grade-sof')); await expect(o.p.locator('table.sof')).toContainText('OR 0.4746 (95% CI 0.316 to 0.713)'); await o.p.close();
});

test('the GRADE table holds the review and no example, keeps judgements, and other shared data stay', async ({ page, context }) => {
  const links = await run(page, BCG, 'Tuberculosis'), bus = '{"_schema":"ma-pooled-v1","_savedAt":"2026-01-01","results":[{"pointEstimate":1,"ciLo":0.5,"ciHi":2,"scale":"ratio","k":3,"label":"Mine"}]}';
  await page.evaluate((b) => localStorage.setItem('ma-pooled-v1', b), bus);
  const { p } = await open(context, links.find((l) => l.page === 'grade-sof')); await expect(p.locator('table.sof tbody tr')).toHaveCount(1); await expect(p.locator('#sof-host, .sof-wrap').first()).not.toContainText('SGLT2');
  expect(await p.evaluate(() => localStorage.getItem('ma-pooled-v1'))).toBe(bus);
  await p.locator('.outcome-row select').filter({ has: p.locator('option[value="moderate"]') }).first().selectOption('moderate'); await p.reload(); await expect(p.locator('#alm-review-bar')).toBeVisible();
  await expect(p.locator('table.sof tbody tr')).toHaveCount(1); await expect(p.locator('table.sof tbody')).toContainText('Moderate');
});

test('a page opened by its own address is unchanged', async ({ page, context }) => {
  await run(page, BCG); const p = await context.newPage();
  for (const n of ['forest-plot', 'mh-peto', 'grade-sof']) { await p.goto(BASE + '/' + n + '/'); await expect(p.locator('#alm-review-bar')).toHaveCount(0); await expect(p.locator('body')).not.toContainText('Vandiviere'); }
  await p.goto(BASE + '/forest-plot/?review=gone'); await expect(p.locator('#alm-review-bar')).toContainText('not in this browser any more');
});

test('means, and diagnostic accuracy, reach their pages', async ({ page, context }) => {
  let links = await run(page, CONT, 'Pain'); let o = await open(context, links.find((l) => l.page === 'forest-plot')); await expect(o.p.locator('#f-measure')).toHaveValue('SMD'); await expect(o.p.locator('#f-scale')).toHaveValue('linear'); await expect(o.p.locator('#alm-review-bar')).not.toContainText('0 means'); await o.p.close();
  await expect(page.locator('#next')).toContainText('about 10 studies'); expect(links.some((l) => l.page === 'mh-peto')).toBe(false);
  links = await run(page, DTA, 'Test'); expect(links.map((l) => l.page)).toEqual(['dta-sroc', 'hsroc', 'rob']);
  o = await open(context, links[1]); await expect(o.p.locator('#f-data')).toHaveValue(/^S1, 45, 8, 5, 92\n/); expect(o.errs).toEqual([]);
});

test('several outcomes: each is kept, opened again with its plan, and removed only when asked twice', async ({ page }) => {
  await run(page, BCG, 'Deaths'); await page.click('#outcome-new'); await expect(page.locator('#data')).toHaveValue('');
  await page.fill('#data', CONT); await page.fill('#outcome-name', 'Pain'); await page.click('#go-plan'); await page.locator('.plan-item[data-id="loo"] input[type=checkbox]').uncheck(); await page.click('#plan-run');
  await expect(page.locator('#review li')).toHaveCount(2); await page.getByRole('button', { name: 'Open Deaths' }).click(); await expect(page.locator('#data')).toHaveValue(/Aronson/); await expect(page.locator('#plan-count')).toContainText('13 studies');
  await page.getByRole('button', { name: 'Open Pain' }).click(); await expect(page.locator('#outcome-name')).toHaveValue('Pain'); await expect(page.locator('.plan-item[data-id="loo"] input[type=checkbox]')).not.toBeChecked();
  await page.reload(); await expect(page.locator('#review li')).toHaveCount(2);
  await page.getByRole('button', { name: 'Remove Deaths' }).click(); await expect(page.locator('#review li')).toHaveCount(2); await page.getByRole('button', { name: 'Remove Deaths for good?' }).click(); await expect(page.locator('#review li')).toHaveCount(1);
});

test('an example is not added to the review, and its pages still open', async ({ page, context }) => {
  await page.goto(BASE + '/analyse-my-data/'); await page.selectOption('#example', 'binary-bcg'); await expect(page.locator('#next a').first()).toBeVisible(); await expect(page.locator('#review')).toBeHidden();
  const p = await context.newPage(); await p.goto(await page.locator('#next a').first().evaluate((a) => a.href)); await expect(p.locator('#alm-review-bar')).toContainText('Example data, 13 studies');
});

test('the download holds the data, plan, figures, words and R script', async ({ page }) => {
  await run(page, BCG, 'Tuberculosis'); const [d] = await Promise.all([page.waitForEvent('download'), page.click('#package-dl')]); expect(d.suggestedFilename()).toBe('tuberculosis.zip');
  const f = zipRead(new Uint8Array(fs.readFileSync(await d.path()))), names = Object.keys(f), text = (n) => Buffer.from(f[n]).toString('utf8');
  for (const n of ['README.txt', 'report.html', 'methods-and-results.txt', 'analysis.R', 'data.txt', 'analysis-plan.json', 'figures/01-main.svg', 'figures/01-main.png']) expect(names).toContain(n);
  expect(text('data.txt')).toBe(BCG); expect(text('methods-and-results.txt')).toContain('Pooled OR 0.475 (0.316 to 0.713)'); expect(Buffer.from(f['figures/01-main.png']).readUInt32BE(16)).toBe(1920); expect(names.filter((n) => /svg$/.test(n)).length).toBe(names.filter((n) => /png$/.test(n)).length);
});

test('phone width: neither the path nor the bar on a page is wider than the screen', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 740 }); const links = await run(page, BCG, 'A long outcome name that goes on for quite a while, all-cause mortality'); expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  for (const n of ['forest-plot', 'mh-peto', 'rob']) { const { p } = await open(context, links.find((l) => l.page === n)); await p.setViewportSize({ width: 360, height: 740 }); const b = await p.locator('#alm-review-bar').boundingBox(); expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(360); await p.close(); }
});

for (const ex of ['effect-se', 'effect-ci-hr', 'correlation', 'proportion', 'continuous', 'messy']) test(`example ${ex}: every page offered reads all its studies`, async ({ page, context }) => {
  test.setTimeout(90000); await page.goto(BASE + '/analyse-my-data/'); await page.selectOption('#example', ex); await page.click('#go-plan'); await page.click('#plan-run'); await expect(page.locator('#next a').first()).toBeVisible();
  const n = await page.evaluate(() => window.AlmReview.get('example').k);
  for (const href of await page.$$eval('#next a', (a) => a.map((x) => x.href))) {
    const { p, errs } = await open(context, { href }), t = p.locator('#f-data, #src, #data'); expect(errs, href).toEqual([]);
    if (!/\/(rob|grade-sof|etd|HTA)\//.test(href)) { expect((await t.first().inputValue()).trim().split('\n').filter((x) => !/^label,|^study,/.test(x)), href).toHaveLength(n); await expect(p.locator('[role=alert]:visible, .err:visible, .error:visible').filter({ hasText: /\S/ }), href).toHaveCount(0); }
    await p.close();
  }
});

test('the chosen model is what the separate pages show', async ({ page, context }) => {
  const EFF = 'study,yi,se,n\n"Smith, North",0.10,0.10,120\nSmith North,0.55,0.15,80\nC,0.25,0.12,100\nD,0.70,0.20,60\nE,0.30,0.18,75';
  const links = await run(page, EFF, 'Pain'), at = (n) => links.find((l) => l.page === n);
  let o = await open(context, at('forest-plot')); await expect(o.p.locator('#alm-review-bar')).toContainText('random effects, REML, Hartung-Knapp interval'); await expect(o.p.locator('#fpo-plot svg')).toBeVisible();
  const main = /REML.*?, (-?\d\.\d+) \(/.exec(await o.p.locator('#alm-review-bar p').first().innerText())[1]; const row = await o.p.locator('#fpo-summary tbody tr').nth(1).innerText();
  expect(Math.abs(Number(/-?\d\.\d+/.exec(row)[0]) - Number(main))).toBeLessThan(0.00056); await expect(o.p.locator('body')).toContainText('Smith, North'); expect(o.e || []).toEqual([]); await o.p.close();
  o = await open(context, at('grade-sof')); await expect(o.p.locator('table.sof')).toContainText('435'); await o.p.close();
  await page.locator('#plan select').first().waitFor(); await page.evaluate(() => { const s = [...document.querySelectorAll('#plan select')].find((x) => [...x.options].some((q) => q.value === 'common')); s.value = 'common'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.locator('#plan-run').click(); await expect(page.locator('#plan-results')).toContainText('0.291 (0.172 to 0.411)');
  o = await open(context, at('gosh')); await expect(o.p.locator('#model')).toHaveValue('FE'); await expect(o.p.locator('#alm-review-bar')).toContainText('common effect, 0.291 (0.172 to 0.411)'); await o.p.close();
  o = await open(context, at('influence')); await expect(o.p.locator('#infest-full')).toContainText('0.2912'); await o.p.close();
});

test('the assumption sliders open with the review studies loaded and analysed', async ({ page, context }) => {
  test.setTimeout(120000); const links = await run(page, BCG, 'Tuberculosis'), l = links.find((x) => x.page === 'assumption-sliders');
  expect(l, 'offered').toBeTruthy();
  const { p, errs } = await open(context, l);
  await expect(p.locator('#input-note')).toContainText('Loaded 13 effect rows', { timeout: 20000 });
  await expect(p.locator('#cards .card, #cards > *').first()).toBeVisible(); expect(errs).toEqual([]);
  // the page works with the plan's own model, and selection favours the side of the pooled effect (benefit is below 1 here)
  await expect(p.locator('#method')).toHaveValue('REML'); await expect(p.locator('#favor')).toHaveValue('negative'); await expect(p.locator('#error')).toHaveText('');
  await expect(p.locator('#result-method')).toContainText('Pooled estimate -0.745'); await expect(p.locator('#result-method')).toContainText('-1.152');
  await expect(p.locator('#card-selection')).toContainText('affirmative negative results');
});
