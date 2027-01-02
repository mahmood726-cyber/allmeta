// evidenceos: app.js set each source link's href straight from report JSON (ctgov_url, doi,
// oa_url, id). A javascript: or data: value became a clickable link. Only http(s) is linked now.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('@playwright/test')); } catch { ({ chromium } = require('playwright')); }
const dir = fileURLToPath(new URL('../../../../evidenceos/', import.meta.url));
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json' };

test('evidenceos: javascript:/data: links from report data are not made clickable', async () => {
  const report = JSON.parse(readFileSync(dir + 'data/report.json', 'utf8'));
  report.trials.forEach(t => { t.ctgov_url = 'javascript:window.__x=1'; });
  report.publications.forEach((p, i) => { p.doi = i % 2 ? 'javascript:window.__x=2' : null; p.oa_url = 'data:text/html,x'; p.id = 'https://openalex.org/W1'; });
  const server = http.createServer((req, res) => {
    const path = req.url.split('?')[0];
    if (path === '/data/report.json') { res.setHeader('content-type', types.json); return res.end(JSON.stringify(report)); }
    try { const f = path === '/' ? 'index.html' : path.slice(1); res.setHeader('content-type', types[f.split('.').pop()] || 'text/plain'); res.end(readFileSync(dir + f)); }
    catch { res.statusCode = 404; res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForSelector('.source-link');
    const hrefs = await page.locator('.source-link').evaluateAll(a => a.map(x => x.getAttribute('href')));
    assert.ok(hrefs.length > 0);
    for (const h of hrefs) assert.ok(h === null || /^https?:/i.test(h), String(h));
    assert.ok(hrefs.some(h => h === 'https://openalex.org/W1'), 'the https id is still used when doi/oa_url are unsafe');
  } finally { await browser.close(); server.close(); }
});
