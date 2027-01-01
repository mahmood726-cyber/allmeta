/**
 * review-dashboard-report.spec.mjs — "Save as one HTML report" on the Review dashboard.
 * Saves a report, opens it from disk (no server) and checks it shows what the page showed, makes no network
 * request, matches its R script to the chosen method, and survives data that could break the embedded file.
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const PAGE = BASE + '/review-dashboard/index.html';

async function saveReport(page, testInfo) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#report')]);
  const file = testInfo.outputPath('report.html'); await dl.saveAs(file); return file;
}
async function openReport(context, file, errors) {
  const rp = await context.newPage();
  rp.on('pageerror', e => errors.push(String(e).slice(0, 200)));
  rp.on('request', r => { const u = r.url(); if (!/^(file|data|blob):/.test(u)) errors.push('network request: ' + u); });
  await rp.goto('file://' + file); await rp.waitForSelector('#article h1');
  return rp;
}

test.describe('Review dashboard: saved report', () => {
  test('opens offline, shows the same headline, and its R script follows the method', async ({ page, context }, testInfo) => {
    await page.goto(PAGE); await page.click('#ex'); await page.waitForSelector('#article h1');
    const head = await page.innerText('#article h1');
    const file = await saveReport(page, testInfo), errors = [];
    const rp = await openReport(context, file, errors);
    expect(await rp.innerText('#article h1')).toBe(head);
    await expect(rp.locator('#reportx')).toContainText('Checks on the data');
    const r1 = await rp.locator('#reportx pre').last().innerText();
    expect(r1).toContain('method = "REML"'); expect(r1).toContain('knha');
    await rp.selectOption('#method', 'FE');
    const r2 = await rp.locator('#reportx pre').last().innerText();
    expect(r2).toContain('method = "FE"'); expect(r2).not.toContain('knha');
    await expect(rp.locator('#reportx')).toContainText('Method: FE');
    expect(errors.filter(e => !/frame-ancestors/.test(e))).toEqual([]);
  });

  test('data that looks like HTML cannot empty or break the report', async ({ page, context }, testInfo) => {
    const csv = 'study,yi,sei\nA <!-- <script>alert(1)</script>,-0.4,0.2\nB </script><b>x</b>,-0.2,0.15\nC,-0.5,0.3\nD,-0.1,0.12\n';
    await page.goto(PAGE); await page.fill('#data', csv); await page.click('#go'); await page.waitForSelector('#article h1');
    const head = await page.innerText('#article h1');
    const file = await saveReport(page, testInfo), errors = [];
    const rp = await openReport(context, file, errors);
    expect(await rp.innerText('#article h1')).toBe(head);
    await expect(rp.locator('#reportx tbody tr')).toHaveCount(4);
    expect(await rp.locator('#reportx b').count()).toBe(0); // the text stays text
    expect(errors.filter(e => !/frame-ancestors/.test(e))).toEqual([]);
  });
});

test.describe('Review dashboard: plan the analyses', () => {
  test('choose, lock, add one later, and the saved report records the plan', async ({ page, context }, testInfo) => {
    await page.goto(PAGE); await page.click('#ex2'); await page.waitForSelector('#article h1');
    await page.click('#tab-plan');
    await expect(page.locator('#plan')).toContainText('Plan the analyses');
    await page.getByRole('button', { name: 'Select all possible' }).click();
    await expect(page.locator('#plan .msg.warn')).toContainText('exploratory analyses chosen');
    await page.getByRole('button', { name: 'Planned and sensitivity only' }).click();
    await page.getByRole('button', { name: 'Lock the plan and run' }).click();
    await expect(page.locator('#plan .msg.ok')).toContainText('Plan locked');
    await expect(page.locator('#plan')).toContainText('Random-effects pooled estimate');
    await page.getByRole('button', { name: /^Run: Cumulative/ }).click();
    await expect(page.locator('#plan')).toContainText('Added after seeing the results');
    const file = await saveReport(page, testInfo), errors = [];
    const rp = await openReport(context, file, errors);
    await expect(rp.locator('#reportx')).toContainText('Analysis plan');
    await expect(rp.locator('#reportx')).toContainText('Plan locked');
    await expect(rp.locator('#reportx')).toContainText('Added after seeing the results');
    expect(errors.filter(e => !/frame-ancestors/.test(e))).toEqual([]);
  });

  test('results stay hidden when planning first; every analysis runs; later changes are noted', async ({ page }) => {
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(PAGE); await page.click('#ex');
    await page.click('#tab-plan'); await expect(page.locator('#plan')).toContainText('Results have already been shown');
    await page.click('#planfirst');
    await expect(page.locator('#article')).toBeHidden(); await expect(page.locator('#explore')).toBeHidden();
    await expect(page.locator('#plan')).toContainText('No result has been shown yet');
    await page.getByRole('button', { name: 'Select all possible' }).click();
    await page.getByRole('button', { name: 'Lock the plan and run' }).click();
    await expect(page.locator('#plan')).toContainText('Locked before this page had shown any result.');
    await expect(page.locator('#plan')).toContainText('Observed studies (REML)'); // trim and fill
    await page.selectOption('#method', 'DL');
    await expect(page.locator('#plan')).toContainText('changed after the plan was locked');
    expect(errors).toEqual([]);
  });
});

test.describe('Review dashboard: write it up', () => {
  test('drafts four sections from the computed numbers, keeps edits in the saved report', async ({ page, context }, testInfo) => {
    await page.goto(PAGE); await page.click('#ex'); await page.waitForSelector('#article h1');
    await page.click('#tab-write');
    await expect(page.locator('#write')).toContainText('What this draft cannot know');
    const results = page.locator('#write textarea').nth(1);
    expect(await results.inputValue()).toMatch(/The pooled odds ratio from 13 studies was \d\.\d\d \(95% CI/);
    await expect(page.locator('#write')).toContainText('Reading level of the computed text');
    expect(await results.inputValue()).toMatch(/In absolute terms, taking \d+(\.\d)? events per 1,000 without treatment/);
    const plain = page.locator('#write textarea').nth(3); await plain.fill('My own plain summary: BCG helped on average.');
    const file = await saveReport(page, testInfo), errors = [];
    const rp = await openReport(context, file, errors);
    await expect(rp.locator('#reportx')).toContainText('Write-up (draft)');
    await expect(rp.locator('#reportx')).toContainText('My own plain summary: BCG helped on average.');
    await expect(rp.locator('#reportx')).toContainText('(edited by the author)');
    await expect(rp.locator('#reportx')).toContainText('The pooled odds ratio from 13 studies');
    await expect(rp.locator('#reportx')).toContainText('In absolute terms, taking');
    expect(errors.filter(e => !/frame-ancestors/.test(e))).toEqual([]);
  });
  test('a typed baseline risk stays with its outcome in the write-up, the saved report and the link', async ({ page, context }, testInfo) => {
    await page.goto(PAGE); await page.click('#ex'); await page.waitForSelector('#article h1');
    await page.locator('#baseline-risk').fill('200');
    await page.click('#tab-write'); const results = page.locator('#write textarea').nth(1), want = 'taking 200 events per 1,000 without treatment (the baseline risk chosen by the authors)';
    expect(await results.inputValue()).toContain(want);
    await results.fill(await results.inputValue() + ' Checked.');
    const rp = await openReport(context, await saveReport(page, testInfo), []);
    await expect(rp.locator('#reportx')).toContainText(want);
    await expect(rp.locator('#reportx .msg.warn')).toHaveCount(0);
    await expect(rp.locator('#baseline-risk')).toHaveValue('200');
    const link = await page.evaluate(() => { const r = AlmReviewDash; return '#v=' + r.encodeState({ text: document.getElementById('data').value, baselines: { 0: 200 } }); });
    const lp = await context.newPage(); await lp.goto(PAGE + link); await lp.waitForSelector('#article h1');
    await expect(lp.locator('#baseline-risk')).toHaveValue('200');
  });
  test('follows the settings, flags an edit whose numbers changed (also in the saved report), and writes up each outcome', async ({ page, context }, testInfo) => {
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(PAGE); await page.click('#ex'); await page.waitForSelector('#article h1');
    await page.click('#tab-write');
    const box = i => page.locator('#write textarea').nth(i), stale = 'changed after it was edited';
    expect(await box(0).inputValue()).toContain('(REML)');
    await box(1).fill('My results text.');
    await expect(page.locator('#write')).not.toContainText(stale);
    await page.selectOption('#method', 'DL');
    expect(await box(0).inputValue()).toContain('DerSimonian-Laird estimator');
    expect(await box(1).inputValue()).toBe('My results text.');
    await expect(page.locator('#write')).toContainText(stale);
    const file = await saveReport(page, testInfo), rerr = [];
    const rp = await openReport(context, file, rerr);
    await expect(rp.locator('#reportx')).toContainText('My results text.');
    await expect(rp.locator('#reportx')).toContainText(stale);
    expect(rerr.filter(e => !/frame-ancestors/.test(e))).toEqual([]);
    await page.getByRole('button', { name: 'Reset to the computed text' }).nth(1).click();
    await expect(page.locator('#write')).not.toContainText(stale);
    expect(await box(1).inputValue()).toContain('The pooled odds ratio');
    await page.click('#ex2'); await page.click('#tab-write');
    await page.selectOption('#write-outcome', '1');
    await expect(page.locator('#write')).toBeVisible(); await expect(page.locator('#article')).toBeHidden();
    expect(await box(0).inputValue()).toContain(await page.locator('#write-outcome option:checked').textContent());
    expect(errors).toEqual([]);
  });
});

test.describe('Review dashboard: absolute terms', () => {
  test('shows events per 1,000 at the studies\' middle control risk and follows an entered baseline', async ({ page }) => {
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(PAGE); await page.click('#ex'); await page.waitForSelector('#article h1');
    await expect(page.locator('#baseline-risk')).toBeVisible();
    const middle = await page.inputValue('#baseline-risk'); // the box and the sentence give the same figure
    expect(Math.round(Number(middle))).toBe(16);
    await expect(page.locator('#article')).toContainText(`In absolute terms, if ${middle} in 1,000 people`);
    await page.fill('#baseline-risk', '200');
    await expect(page.locator('#article')).toContainText('In absolute terms, if 200 in 1,000 people');
    await expect(page.locator('#article')).toContainText('events per 1,000 with treatment');
    await expect(page.locator('#article')).toContainText(/So about \d+ people would need treatment for one fewer to have the event \(95% interval \d+ to \d+\); this is the number needed to treat\./);
    await page.fill('#baseline-risk', '1500'); // not a risk: say so instead of going back to the default unseen
    await expect(page.locator('#article')).toContainText('Enter a baseline risk from 0.1 to below 1,000');
    await expect(page.locator('#article')).not.toContainText('In absolute terms, if');
    expect(errors).toEqual([]);
  });
});

test.describe('Review dashboard: smallest effect that matters', () => {
  test('reads the interval against a typed threshold, keeps it in the write-up, link and saved report', async ({ page, context }, testInfo) => {
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(PAGE); await page.click('#ex'); await page.waitForSelector('#article h1');
    await page.fill('#importance-threshold', '0.85');
    await expect(page.locator('#article')).toContainText('count as too small to matter');
    await page.fill('#importance-threshold', '1');
    await expect(page.locator('#article')).toContainText('Enter a ratio above 0');
    await page.fill('#importance-threshold', '0.85');
    await page.click('#tab-write');
    expect(await page.locator('#write textarea').nth(1).inputValue()).toMatch(/smallest effect that matters \(effects between 0\.85 and 1\.18/);
    const file = await saveReport(page, testInfo), rerrors = [];
    const rp = await openReport(context, file, rerrors);
    await expect(rp.locator('#reportx')).toContainText('smallest effect that matters (effects between 0.85');
    expect(rerrors.filter(e => !/frame-ancestors/.test(e))).toEqual([]); expect(errors).toEqual([]);
  });
});

test.describe('Review dashboard: funnel zones', () => {
  test('significance zones and the random-effects funnel can be switched on and off', async ({ page }) => {
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(PAGE); await page.click('#ex'); await page.waitForSelector('#article h1');
    const fig = page.locator('#article section', { hasText: 'Do the small studies tell a different story?' });
    const before = await fig.locator('svg polygon').count();
    await page.check('#funnel-zones');
    expect(await fig.locator('svg polygon').count()).toBe(before + 4);
    await expect(fig.locator('figcaption')).toContainText('Shaded: the study');
    await page.check('#funnel-re');
    expect(await fig.locator('svg polyline').count()).toBe(2);
    await expect(fig.locator('figcaption')).toContainText('Dashed:');
    await page.uncheck('#funnel-zones'); await page.uncheck('#funnel-re');
    expect(await fig.locator('svg polygon').count()).toBe(before);
    expect(errors).toEqual([]);
  });
  test('zone edges are at 1.96 and 2.576 standard errors from no effect; no spread is said, not shown as nothing', async ({ page }) => {
    await page.goto(PAGE); await page.fill('#data', 'study,yi,sei\nA,0.30,0.10\nB,0.31,0.20\nC,0.29,0.30\nD,0.30,0.15'); await page.click('#go'); await page.waitForSelector('#article h1');
    const fig = page.locator('#article section', { hasText: 'Do the small studies tell a different story?' });
    await page.check('#funnel-zones'); await page.check('#funnel-re');
    // the triangle gives the scale: its base is 2 x 1.96 x the largest SE wide
    const P = await fig.locator('svg polygon').evaluateAll((a) => a.map((x) => x.getAttribute('points').split(' ').map((q) => q.split(',').map(Number))));
    const unit = (P[0][2][0] - P[0][1][0]) / (2 * 1.96), edge = (q) => (q[1][0] - q[0][0]) / unit / ((q[1][1] - q[0][1]) / (P[0][1][1] - P[0][0][1]));
    expect(edge(P[1])).toBeCloseTo(1.96, 6); expect(edge(P[2])).toBeCloseTo(-1.96, 6); expect(edge(P[3])).toBeCloseTo(2.576, 6); expect(edge(P[4])).toBeCloseTo(-2.576, 6);
    await expect(fig.locator('svg polyline')).toHaveCount(0); await expect(fig.locator('figcaption')).toContainText('No dashed lines');
  });
});

test.describe('Review dashboard: risk of bias section', () => {
  test('appears only when the data have ratings, compares groups, and the buttons change which studies are in use', async ({ page }) => {
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(PAGE); await page.click('#ex'); await page.waitForSelector('#article h1');
    await expect(page.locator('#article')).not.toContainText('Does risk of bias change the answer?');
    await page.click('#ex2'); await page.waitForSelector('#article h1');
    const sec = page.locator('#article section', { hasText: 'Does risk of bias change the answer?' });
    await expect(sec).toContainText('Low risk only');
    await expect(sec).toContainText('compare the point estimates as well as the intervals');
    const before = await sec.locator('tr').first().textContent();
    await sec.getByRole('button', { name: 'Keep low-risk studies only' }).click();
    await expect(page.locator('#article')).toContainText('left out by you');
    // The same left-out set must reach the write-up and survive a look at another outcome.
    await expect(sec).toContainText('All 4 studies in use are rated low risk');
    await page.click('#tab-write'); await expect(page.locator('#write textarea').first()).toHaveValue(/^We pooled 4 studies/); await page.click('#tab-story');
    const chips = page.locator('#article [aria-label=Outcome] button'); await chips.nth(1).click(); await chips.nth(0).click();
    await expect(sec).toContainText('Studies in use (4)');
    await expect(sec.getByRole('button', { name: 'Keep low-risk studies only' })).toBeDisabled();
    await sec.getByRole('button', { name: 'Put everything back' }).click();
    await expect(page.locator('#article')).not.toContainText('left out by you');
    await expect(sec).toContainText('Studies in use (7)');
    // one low-risk study: the button that would leave a single study is off, and unrated studies are counted aloud
    await page.fill('#data', 'study,yi,vi,rob\nA,.3,.02,low\nB,.1,.03,high\nC,.2,.04,high\nD,.5,.03,'); await page.click('#go');
    await expect(sec).toContainText('1 study in use has no rating'); await expect(sec.getByRole('button', { name: 'Keep low-risk studies only' })).toBeDisabled();
    await sec.getByRole('button', { name: 'Leave out high-risk studies' }).click(); await expect(sec).toContainText('Studies in use (2)');
    expect(errors).toEqual([]);
  });
});
