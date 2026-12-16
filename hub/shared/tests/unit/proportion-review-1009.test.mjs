import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const root = new URL('../../../../', import.meta.url);
const origin = 'http://127.0.0.1:8000';
const sample = '5,50,A\n10,60,B\n3,40,C';
let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });

// Serve checkout bytes through interception: no server or external network is used.
async function open(t) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  t.after(() => context.close());
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const path = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    const file = new URL(path, root);
    if (!file.href.startsWith(root.href)) return route.abort();
    const types = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml' };
    try {
      await route.fulfill({ body: await readFile(file), contentType: types[path.split('.').pop()] || 'application/octet-stream' });
    } catch { await route.fulfill({ status: 404, body: 'Not found' }); }
  });
  const page = await context.newPage();
  await page.goto(origin + '/proportion-ma/index.html');
  await page.locator('#res-body tr.pooled-row').waitFor();
  return page;
}
async function run(page, src) {
  await page.locator('#src').fill(src);
  await page.locator('#btn-run').click();
}
const snapshot = page => page.evaluate(() => ({
  src: document.getElementById('src').value,
  result: window._almLastPropMA(),
  details: window.__almPropValidation.snapshot(),
  forest: document.getElementById('forest').innerHTML,
  table: document.getElementById('res-body').innerHTML,
  het: document.getElementById('het').innerHTML,
  status: document.getElementById('analysis-status').hidden,
  hash: location.hash,
}));

for (const [name, sep] of [['semicolon', ';'], ['tab', '\t']]) {
  for (const via of ['paste', 'file']) {
    test(`rejected ${name} ${via} preserves the analysis and Undo history`, async t => {
      const page = await open(t);
      const initial = await page.locator('#src').inputValue();
      await run(page, sample);
      const previous = await snapshot(page);
      const csv = ['events,total,label', '5,50,A', '10,60,B'].join('\n').replaceAll(',', sep);
      if (via === 'paste') {
        await page.locator('#alm-csv-mount textarea').fill(csv);
        await page.locator('#alm-csv-mount button[data-action=parse-paste]').click();
      } else {
        await page.locator('#alm-csv-mount input[type=file]').setInputFiles({ name: 'studies.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
      }
      await page.waitForFunction(() => document.querySelector('#alm-csv-mount [data-section=warnings]').textContent.includes('CSV rejected'));
      assert.match(await page.locator('#alm-csv-mount [data-section=warnings]').textContent(), new RegExp(name));
      assert.deepEqual(await snapshot(page), previous, 'rejected upload must leave input, results and exports intact');
      await page.locator('#alm-undo-mount button[data-action=undo]').click();
      assert.equal(await page.locator('#src').inputValue(), initial, 'rejection must not consume an Undo step');
    });
  }
}

// Synthetic formatting cases, not research data or hardcoded numerical oracles.
for (const [name, src] of [
  ['near zero', '3,100000,A\n5,120000,B\n2,90000,C'],
  ['near 100', '99997,100000,A\n119995,120000,B\n89998,90000,C'],
  ['closer to 100', '999999997,1000000000,A\n1199999995,1200000000,B\n899999998,900000000,C'],
]) {
  test(`precision note resolves pooled estimate and CI ${name}`, async t => {
    const page = await open(t);
    await run(page, src);
    const fit = await page.evaluate(() => window._almLastPropMA());
    const note = await page.locator('#k-warn').textContent();
    const match = note.match(/pooled ([\d.e+-]+)% \(95% CI ([\d.e+-]+)% to ([\d.e+-]+)%\)/);
    assert.ok(match, note);
    const actual = [fit.poolP, fit.poolLo, fit.poolHi];
    const shown = match.slice(1).map(Number).map(p => p / 100);
    actual.forEach((value, i) => {
      assert.ok(shown[i] > 0 && shown[i] < 1, `non-boundary value rounded to a boundary: ${note}`);
      assert.ok(Math.abs(shown[i] - value) <= 0.005 * Math.min(value, 1 - value), `precision lost: ${note}`);
    });
    assert.ok(shown[1] < shown[0] && shown[0] < shown[2], 'CI endpoints must remain distinct');
  });
}

for (const [edge, bound] of [['min', '0.1'], ['min', '0.099'], ['max', '0.1'], ['max', '0.101']]) {
  test(`study square edges stay inside the plot at ${edge}=${bound}`, async t => {
    const page = await open(t);
    await run(page, sample);
    const fit = await page.evaluate(() => window._almLastPropMA());
    const input = page.locator(`#alm-axis-mount input[data-edge=${edge}]`);
    await input.fill(bound);
    await input.press('Tab');
    const geometry = await page.locator('#forest').evaluate(svg => {
      const axis = svg.querySelector('.forest-axis');
      return {
        left: +axis.getAttribute('x1'), right: +axis.getAttribute('x2'),
        squares: [...svg.querySelectorAll('rect')].map(rect => ({
          x: +rect.getAttribute('x'), width: +rect.getAttribute('width'), height: +rect.getAttribute('height'),
        })),
      };
    });
    assert.ok(geometry.squares.length > 0, 'boundary study must still be drawn');
    for (const r of geometry.squares) {
      assert.ok(r.x >= geometry.left - 1e-8, JSON.stringify({ r, left: geometry.left }));
      assert.ok(r.x + r.width <= geometry.right + 1e-8, JSON.stringify({ r, right: geometry.right }));
      assert.ok(r.width > 0 && r.width <= r.height + 1e-8);
    }
    assert.deepEqual(await page.evaluate(() => window._almLastPropMA()), fit, 'axis changes must not change estimates');
  });
}
