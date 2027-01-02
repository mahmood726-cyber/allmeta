import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
const root = new URL('../../../../', import.meta.url), origin = 'http://127.0.0.1:8000';
let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });
async function open(t, path, hash = '') {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  t.after(() => context.close());
  await context.route('**/*', async route => {
    const u = new URL(route.request().url());
    const f = new URL(decodeURIComponent(u.pathname).replace(/^\/+/, ''), root);
    if (u.origin !== origin || !f.href.startsWith(root.href)) return route.abort();
    const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml' };
    try { await route.fulfill({ body: await readFile(f), contentType: types[f.pathname.split('.').pop()] || 'application/octet-stream' }); }
    catch { await route.fulfill({ status: 404, body: 'Not found' }); }
  });
  const page = await context.newPage();
  await page.addInitScript(() => { window.__fxh08 = 0; });
  await page.goto(`${origin}/${path}/index.html${hash}`);
  return page;
}
const payload = '<img src=x onerror=window.__fxh08=1>';
const configs = [
  ['analyse-my-data', '#data', '#go', () => `study,yi,se\n${payload},.1,.1\nB,.2,.2\nC,.3,.15`],
  ['crossed-ma', '#f-data', '#btn-run', s => s.replace(/^11,/gm, payload + ',')],
  ['limit-ma', '#src', '#btn-run', s => s.replace('S01', payload)],
  ['rare-events-glmm', '#src', '#btn-run', s => s.replace('Trial 1', payload)],
  ['pubbias-tests', '#src', '#btn-run', s => s.split('\n').map((l, i) => l + ', ' + (i ? 'S' + i : payload)).join('\n')],
  ['multilevel-ma', '#src', '#btn-run', s => s.replace('outcome A', payload)],
  ['prediction-interval-ma', '#f-data', '#btn-run', () => `study,y,se\n${payload},.1,.1\nB,.2,.2\nC,.3,.15`],
  ['rob', '#add-label', '#btn-add', () => payload],
  ['p-curve', '#src', '#btn-run', s => s + '\n' + payload],
  ['rve-meta', '#src', '#btn-run', s => s.replace(/^1,/gm, payload + ',')],
  ['influence', '#src', '#btn-run', s => s.replace('Smith', payload)],
  ['cross-design', '#src', '#btn-run', s => s.replace('RCT 1', payload)],
  ['nma-inconsistency', '#src', '#btn-run', s => s.replace(/\bA(?=,)/g, payload)],
  ['cross-network', '#src', '#btn-run', s => s.replaceAll('A_vs_B', payload)],
  ['exact-rare-events', '#f-data', '#btn-run', () => `study,x,n,y,m\n${payload},0,100,2,100\nB,1,90,3,90`],
];
for (const [name, input, run, mutate] of configs) {
  test(`fxh08 browser ${name}: pasted markup is inert in the real page`, { timeout: 30000 }, async t => {
    const page = await open(t, name);
    if (name === 'crossed-ma' && !(await page.locator(input).inputValue())) await page.locator('#f-example').selectOption('konst');
    if (name === 'rob') await page.locator('#add-text').fill('Random allocation by computer. Participants were blinded.');
    const value = mutate(await page.locator(input).inputValue());
    assert.ok(value.includes(payload), 'probe must reach the input');
    await page.locator(input).fill(value);
    await page.locator(run).click();
    await page.waitForTimeout(600);
    assert.equal(await page.evaluate(() => window.__fxh08), 0);
    assert.equal(await page.locator('img[src="x"]').count(), 0);
    // Each probe exercises actual page input and click handlers. Not every page displays labels.
  });
}

test('fxh08 browser limit-ma: inherited URL src is not restored into the real input', async t => {
  const data = { v: 1, safe: true, ['__proto__']: { src: 'injected,1,0.1' } };
  const page = await open(t, 'limit-ma', '#' + Buffer.from(JSON.stringify(data)).toString('base64'));
  assert.notEqual(await page.locator('#src').inputValue(), data.__proto__.src);
});
