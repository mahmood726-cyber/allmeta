// Input sweep r5 (Codex-led read, each case run in the real page before and after):
//  copas: "0.4,,100,A" read the sample size as the SE; "2020 0.4 0.1" read the year as the effect (pooled effect 2021).
//  p-curve hMP: ",0.2" had its empty p-value dropped, so the WEIGHT became the p-value ("Combined 2 p-values").
//  p-uniform* and hybrid: the heading row was skipped unread, so SE-before-effect, an SD, a variance under the SE scale and an extra column all passed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
const ROOT = resolve(fileURLToPath(new URL('../../../../', import.meta.url)));
async function open(browser, folder) {
  const page = await (await browser.newContext()).newPage();
  await page.route('file:///**', (r) => r.fulfill({ path: fileURLToPath(r.request().url()) }).catch(() => r.abort()));
  await page.goto(pathToFileURL(resolve(ROOT, folder, 'index.html')).href);
  await page.waitForTimeout(400);
  return page;
}
const withBrowser = (fn) => async () => { const b = await chromium.launch(); try { await fn(b); } finally { await b.close(); } };

test('copas: a blank SE cell and a leading year are not read as studies, and the page says so', withBrowser(async (b) => {
  const page = await open(b, 'copas');
  const good = '0.25, 0.08\n0.18, 0.10\n0.40, 0.15';
  for (const bad of ['0.4,,100,A', ',0.1,100,A', '2020\t0.4\t0.1\tA']) {
    const scan = await page.evaluate((t) => window.AlmCopasInput.scanLines(t), good + '\n' + bad);
    assert.deepEqual([...scan.unread], [4], JSON.stringify(bad));
    assert.equal(scan.used, 3, JSON.stringify(bad));
    await page.fill('#src', good + '\n' + bad); await page.click('#btn-run'); await page.waitForTimeout(600);
    const body = await page.evaluate(() => document.body.innerText);
    assert.match(body, /k = 3/, JSON.stringify(bad) + ' must not become a fourth study');
    assert.match(body, /1 line\(s\) were not read and are left out \(line 4\)/, JSON.stringify(bad));
  }
}));
test('copas: ordinary rows, labels after the numbers are still read', withBrowser(async (b) => {
  const page = await open(b, 'copas');
  for (const t of ['0.25, 0.08\n0.18, 0.10\n0.40, 0.15\n0.30, 0.09', '0.25,0.08,A\n0.18,0.10,B\n0.40,0.15,C\n0.30,0.09,D', '0.25 0.08 A\n0.18 0.10 B\n0.40 0.15 C\n0.30 0.09 D']) {
    const scan = await page.evaluate((x) => window.AlmCopasInput.scanLines(x), t);
    assert.equal(scan.unread.length, 0, t); assert.equal(scan.used, 4, t);
  }
}));
test('hMP: a row with an empty p-value cell is refused, not read with its weight as the p-value', withBrowser(async (b) => {
  const page = await open(b, 'p-curve');
  for (const t of ['p,weight\n,0.2\n,0.3', 'p;weight\n;0.2\n;0.3', 'p\tweight\n\t0.2\n\t0.3']) {
    await page.fill('#hmp-data', t); await page.click('#hmp-run'); await page.waitForTimeout(500);
    const st = await page.evaluate(() => document.getElementById('hmp-status').innerText);
    assert.match(st, /empty p-value cell/, JSON.stringify(t)); assert.doesNotMatch(st, /Combined/, JSON.stringify(t));
  }
  await page.fill('#hmp-data', 'p,weight\n0.01,1\n0.04,2\n0.2,1'); await page.click('#hmp-run'); await page.waitForTimeout(500);
  assert.match(await page.evaluate(() => document.getElementById('hmp-status').innerText), /Combined 3 p-values/);
}));
test('p-uniform* and hybrid: a heading that says the columns are wrong is refused; correct headings still run', withBrowser(async (b) => {
  const page = await open(b, 'p-curve');
  const rows = '\nA,0.4,0.1\nB,0.6,0.2\nC,0.3,0.15\nD,0.5,0.1';
  const cases = [
    ['se', 'study,effect,SE,n' + '\nA,0.4,0.1,100\nB,0.6,0.2,120\nC,0.3,0.15,90\nD,0.5,0.1,110', /4 columns/],
    ['se', 'study,SE,effect\nA,0.1,0.4\nB,0.2,0.6\nC,0.15,0.3\nD,0.1,0.5', /before "effect"/],
    ['se', 'study,effect,SD' + rows, /standard deviation/],
    ['se', 'study,effect,variance' + rows, /is a variance but the scale above is set to standard error/],
    ['var', 'study,effect,SE' + rows, /is a standard error but the scale above is set to variance/],
  ];
  for (const [scale, text, why] of cases) {
    await page.selectOption('#pst-scale', scale); await page.fill('#pst-data', text); await page.click('#pst-run'); await page.waitForTimeout(500);
    const st = await page.evaluate(() => document.getElementById('pst-status').innerText);
    assert.match(st, why, JSON.stringify(text)); assert.doesNotMatch(st, /fitted/, JSON.stringify(text));
  }
  for (const [scale, text] of [['se', 'study,effect,SE' + rows], ['var', 'study,effect,variance\nA,0.4,0.01\nB,0.6,0.04\nC,0.3,0.0225\nD,0.5,0.01'], ['se', 'study effect se' + rows.replace(/,/g, ' ')]]) {
    await page.selectOption('#pst-scale', scale); await page.fill('#pst-data', text); await page.click('#pst-run'); await page.waitForTimeout(1500);
    assert.match(await page.evaluate(() => document.getElementById('pst-status').innerText), /fitted to 4 studies/, JSON.stringify(text));
  }
  const hy = [['study,effect,SE,n,type\nA,0.4,0.1,100,c\nB,0.6,0.2,120,r\nC,0.3,0.15,90,c\nD,0.5,0.1,110,r', /5 columns/], ['study,SE,effect,type\nA,0.1,0.4,c\nB,0.2,0.6,r\nC,0.15,0.3,c\nD,0.1,0.5,r', /before "effect"/]];
  for (const [text, why] of hy) {
    await page.selectOption('#hyb-scale', 'se'); await page.fill('#hyb-data', text); await page.click('#hyb-run'); await page.waitForTimeout(500);
    const st = await page.evaluate(() => document.getElementById('hyb-status').innerText);
    assert.match(st, why, JSON.stringify(text)); assert.doesNotMatch(st, /fitted/);
  }
  await page.selectOption('#hyb-scale', 'se'); await page.fill('#hyb-data', 'study,effect,SE,type\nA,0.4,0.1,c\nB,0.6,0.2,r\nC,0.3,0.15,c\nD,0.5,0.1,r'); await page.click('#hyb-run'); await page.waitForTimeout(1500);
  assert.match(await page.evaluate(() => document.getElementById('hyb-status').innerText), /Hybrid method fitted/);
}));
