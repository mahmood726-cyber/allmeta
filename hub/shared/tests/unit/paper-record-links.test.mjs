// Paper Studio's "Data check" lists each included record with links built from the record's
// DOI and address. Records come from imported files. A quote in the DOI used to end the
// href attribute, so the rest became attributes of the link (an event handler ran when the
// pointer passed over it), and a javascript: address became a link that ran on click.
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

async function links(t, records) {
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
  await page.addInitScript(r => localStorage.setItem('sr-records-v1', r), JSON.stringify({ _schema: 'sr-records-v1',
    records: records.map((r, i) => ({ id: 'r' + i, title: 'Trial ' + i, authors: [], year: '2020', r1: { d: 'include' }, r2: { d: 'include' }, ...r })) }));
  await page.goto(origin + '/paper/index.html');
  await page.waitForFunction(() => window.PaperStudio?.renderDataCheck && window.RapidMeta?.state?.trials?.length);
  return page.evaluate(() => {
    const box = document.createElement('div');
    box.innerHTML = window.PaperStudio.renderDataCheck();
    return [...box.querySelectorAll('.dc-row')].map(row => [...row.querySelectorAll('a')].map(a => ({
      text: a.textContent, href: a.getAttribute('href'), extra: a.getAttributeNames().filter(n => !['class', 'target', 'rel', 'href'].includes(n)) })));
  });
}

test('a quote in a DOI stays inside the link address', async t => {
  const [[doi]] = await links(t, [{ doi: '10.1/x" onpointerenter="window.ran=1' }]);
  assert.deepEqual(doi, { text: 'DOI', href: 'https://doi.org/10.1/x" onpointerenter="window.ran=1', extra: [] });
});

test('only web addresses become links', async t => {
  const rows = await links(t, [{ url: 'javascript:window.ran=1' }, { ctgovUrl: 'javascript:window.ran=1' },
    { url: 'javascript:window.ran=1//clinicaltrials.gov' }]);
  assert.deepEqual(rows, [[], [], []]);
});

test('control: ordinary links are unchanged', async t => {
  const rows = await links(t, [{ doi: '10.1016/S0140-6736(20)30183-5', pmid: '123' }, { url: 'https://example.org/a?b=1&c=2' }, { nct: 'NCT01234567' }]);
  assert.deepEqual(rows.map(r => r.map(a => a.text + ' ' + a.href)), [
    ['PubMed https://pubmed.ncbi.nlm.nih.gov/123/', 'DOI https://doi.org/10.1016/S0140-6736(20)30183-5'],
    ['Source https://example.org/a?b=1&c=2'],
    ['CT.gov https://clinicaltrials.gov/study/NCT01234567']]);
});
