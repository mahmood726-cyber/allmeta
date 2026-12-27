// A project file ("Load project" on /project/) restores every saved key, so a risk-of-bias
// verdict, framework or domain id in it is text from someone else. rob/ and review-project/
// put those values into innerHTML unescaped, so opening either page after loading such a
// file ran the script in it. The values must be shown as text, and normal ones unchanged.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const root = new URL('../../../../', import.meta.url);
const origin = 'http://127.0.0.1:8000';
const types = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml' };
let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });

// Serve checkout bytes through interception: no server or external network is used.
async function loadProject(t, studies) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  t.after(() => context.close());
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    const file = new URL(decodeURIComponent(url.pathname).replace(/^\/+/, ''), root);
    if (url.origin !== origin || !file.href.startsWith(root.href)) return route.abort();
    try { await route.fulfill({ body: await readFile(file), contentType: types[file.pathname.split('.').pop()] || 'application/octet-stream' }); }
    catch { await route.fulfill({ status: 404, body: 'Not found' }); }
  });
  const page = await context.newPage();
  await page.addInitScript(() => { window.__ran = []; });
  await page.goto(origin + '/project/index.html');
  const project = { _schema: 'allmeta-project-v1', entries: { 'rob-assess-v1': JSON.stringify({ studies }) } };
  await page.locator('.alm-proj-load input').setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
  await page.waitForFunction(() => localStorage.getItem('rob-assess-v1'));
  return page;
}
const study = (over = {}) => ({ id: 's1', label: 'Trial A', framework: 'RoB2', text: '',
  domains: ['D1', 'D2', 'D3', 'D4', 'D5'].map(id => ({ id, name: 'Domain ' + id })),
  suggestion: { verdicts: { D1: 'low', D2: 'low', D3: 'low', D4: 'low', D5: 'low' }, support: {}, cues: {}, confidence: {}, answers: {} },
  answers: {}, override: {}, confirmed: {}, ...over });
const evil = n => `"' data-evil='${n}'><img src=x onerror="__ran.push('${n}')">`;
// Script that ran, and elements that picked up an injected attribute.
const injected = async page => {
  await page.waitForTimeout(400);
  return page.evaluate(() => window.__ran.concat([...document.querySelectorAll('[data-evil]')].map(e => 'attribute ' + e.getAttribute('data-evil'))));
};

const hostile = [
  study({ override: { D1: evil('override') } }),
  study({ id: evil('id'), suggestion: { verdicts: { D1: evil('suggested') }, support: {}, cues: {}, confidence: {}, answers: {} } }),
  study({ id: 's3', framework: evil('framework') }),
  study({ id: 's4', framework: 'ROBINS-I', domains: [{ id: evil('domain'), name: 'x' }] }),
];

for (const path of ['rob', 'review-project']) {
  test(`${path}: text in a loaded project file is not run as HTML`, async t => {
    const page = await loadProject(t, hostile);
    await page.goto(`${origin}/${path}/index.html`);
    await page.locator(path === 'rob' ? '#rob-table .chip' : '#panel-appraisal .rl').first().waitFor({ state: 'attached' });
    assert.deepEqual(await injected(page), []);
  });
}

test('control: ordinary judgements look the same as before', async t => {
  const page = await loadProject(t, [study({ label: "O'Brien 2020", override: { D2: 'high' } })]);
  await page.goto(origin + '/rob/index.html');
  assert.deepEqual(await page.locator('#rob-table .chip').allTextContents(), ['Low', 'High', 'Low', 'Low', 'Low', 'High']);
  assert.equal(await page.locator('#rob-table .chip.high').count(), 2);
  assert.match(await page.locator('.study-head').textContent(), /O'Brien 2020 \(RoB2\)Overall: High/);
  await page.locator("[data-act='verdict'][data-d='D2']").selectOption('some');
  assert.equal(await page.locator('#rob-table .chip.some').count() > 0, true);
  await page.goto(origin + '/review-project/index.html');
  assert.equal(await page.locator('#panel-appraisal .rl-label').textContent(), "O'Brien 2020");
  assert.equal(await page.locator('#panel-appraisal .rl.rl-some:not(.overall)').getAttribute('title'), 'D2: some-concerns');
});
