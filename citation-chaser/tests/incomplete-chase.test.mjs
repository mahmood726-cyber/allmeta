// Run from the repository root: node --test citation-chaser/tests/incomplete-chase.test.mjs
// Needs Playwright with Chromium (PLAYWRIGHT_CHROMIUM may point at the browser binary).
// OpenAlex is replaced by fixed responses. A chase that skips seeds, loses references
// or hits the cited-by cap must say so; DOIs written the usual ways must be read.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

const work = (id, extra = {}) => ({ id: 'https://openalex.org/' + id, title: 'Work ' + id, publication_year: 2019,
  doi: 'https://doi.org/10.1000/' + id.toLowerCase(), cited_by_count: 1, authorships: [], ...extra });

let browser, server, base;
test.before(async () => {
  server = http.createServer(async (req, res) => {
    const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    try { res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(await readFile(p)); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {});
});
test.after(async () => { await browser?.close(); server?.close(); });

async function chase(seeds, { failSeed = false, failCites = null, max = '10' } = {}) {
  const page = await browser.newPage();
  await page.route('https://api.openalex.org/**', route => {
    const u = new URL(route.request().url());
    const json = body => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
    if (u.pathname.startsWith('/works/doi:')) {
      if (failSeed && /lancet/i.test(decodeURIComponent(u.pathname))) return route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '' });
      const doi = decodeURIComponent(u.pathname.slice('/works/doi:'.length));
      return json(work('W' + (doi.length * 1000 + 1), { referenced_works: ['https://openalex.org/W11', 'https://openalex.org/W12', 'https://openalex.org/W13'] }));
    }
    const f = u.searchParams.get('filter') || '';
    if (f.startsWith('openalex_id:')) return json({ results: [work('W11'), work('W12')] });   // W13 is not returned
    if (f.startsWith('cites:') && failCites && failCites.test(f)) return route.fulfill({ status: 429, headers: { 'access-control-allow-origin': '*' }, body: '' });
    if (f.startsWith('cites:')) return json({ meta: { count: 120 }, results: Array.from({ length: 10 }, (_, i) => work('W9' + i)) });
    return route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, body: '' });
  });
  await page.goto(base + '/citation-chaser/');
  await page.fill('#seeds', seeds);
  await page.selectOption('#direction', 'both');
  await page.fill('#max-cites', max);
  await page.click('#btn-run');
  await page.waitForFunction(() => /^(Done|Cancelled|No valid)/.test(document.getElementById('status').textContent), null, { timeout: 10000 });
  const out = { status: await page.textContent('#status'), n: Number(await page.textContent('#m-n')),
    parsed: await page.evaluate(s => window.__almChase.parseSeedInput(s), seeds) };
  await page.close();
  return out;
}

test('DOIs written as doi:, DOI: and dx.doi.org are read; unreadable lines are reported', async () => {
  const r = await chase('doi:10.1056/NEJMoa1911303\nDOI: 10.1001/jama.2019.1234.\nhttps://dx.doi.org/10.1016/S0140-6736(19)32131-2\nSmith J et al. Lancet 2019');
  assert.deepEqual(r.parsed.map(s => s.id), ['10.1056/NEJMoa1911303', '10.1001/jama.2019.1234', '10.1016/S0140-6736(19)32131-2']);
  assert.match(r.status, /1 line\(s\) not recognised/);
  assert.match(r.status, /Smith J et al\. Lancet 2019/);
});

test('missing references and the cited-by cap are reported, not silently dropped', async () => {
  const r = await chase('10.1056/NEJMoa1911303');
  assert.match(r.status, /1 listed reference\(s\) could not be retrieved/);
  assert.match(r.status, /110 citing work\(s\) not fetched/);
  assert.equal(r.n, 1 + 2 + 10);
});

test('a seed that cannot be resolved is reported in the final message', async () => {
  const r = await chase('10.1056/NEJMoa1911303\n10.1016/lancet.2019', { failSeed: true });
  assert.match(r.status, /1 seed\(s\) could not be resolved/);
});

test('a cited-by request that fails is reported in the final message', async () => {
  // Two seeds; OpenAlex refuses (HTTP 429) the cited-by request of the second one.
  const r = await chase('10.1056/NEJMoa1911303\n10.1016/lancet.2019', { failCites: /W19001/ });
  assert.match(r.status, /^Done/);
  assert.match(r.status, /cited-by list\(s\) could not be fetched for 1 seed\(s\)/);
});

// Cancelling during the 2nd reference batch must keep the 40 references the 1st batch returned
// (as on main) and end on the "Cancelled" message.
test('cancelling mid-chase keeps the references already retrieved', async () => {
  const page = await browser.newPage();
  const refs = Array.from({ length: 41 }, (_, i) => 'https://openalex.org/W' + (2 + i));
  let batch = 0;
  await page.route('https://api.openalex.org/**', route => {
    const u = new URL(route.request().url());
    const json = body => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
    if (u.pathname === '/works/W1') return json(work('W1', { referenced_works: refs }));
    const f = u.searchParams.get('filter') || '';
    if (f.startsWith('openalex_id:')) {
      batch++;
      if (batch === 1) return json({ results: f.slice('openalex_id:'.length).split('|').map(id => work(id)) });
      setTimeout(() => route.abort().catch(() => {}), 8000);   // hangs until the user cancels
      return;
    }
    return route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, body: '' });
  });
  await page.goto(base + '/citation-chaser/');
  await page.fill('#seeds', 'W1');
  await page.selectOption('#direction', 'refs');
  await page.click('#btn-run');
  await new Promise(r => { const t = setInterval(() => { if (batch >= 2) { clearInterval(t); r(); } }, 20); });
  await page.click('#btn-cancel');
  await page.waitForFunction(() => document.getElementById('btn-run').disabled === false, null, { timeout: 10000 });
  const status = await page.textContent('#status');
  const n = Number(await page.textContent('#m-n'));
  await page.close();
  assert.equal(n, 41, 'seed + 40 retrieved references: ' + status);
  assert.match(status, /^Cancelled\. 41 unique works/);
});

test('DOIs with a subdivided registrant (10.1000.10/...) and www.doi.org links are read', async () => {
  const r = await chase('10.1000.10/123\nhttps://www.doi.org/10.1000/xyz');
  assert.deepEqual(r.parsed.map(s => s.id), ['10.1000.10/123', '10.1000/xyz']);
  assert.doesNotMatch(r.status, /not recognised/);
});

test('the cap named in the message is the one applied (OpenAlex gives at most 200 per request)', async () => {
  const r = await chase('10.1056/NEJMoa1911303', { max: '500' });
  assert.match(r.status, /cap of 200 per seed/);
});
