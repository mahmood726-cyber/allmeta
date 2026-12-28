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
