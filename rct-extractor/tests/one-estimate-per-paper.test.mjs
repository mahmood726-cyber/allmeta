// Run from the repository root: node --test rct-extractor/tests/one-estimate-per-paper.test.mjs
// Needs Playwright with Chromium (PLAYWRIGHT_CHROMIUM may point at the browser binary).
// The effects extracted from one paper must reach the ma-studies-v1 bus as ONE study,
// and sending again must not add a second copy.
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
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

// One NEJM-style abstract: primary outcome plus three secondary outcomes, all HRs.
const ABSTRACT = 'The primary outcome occurred in 386 patients (16.3%) in the dapagliflozin group and in 502 patients (21.2%) in the placebo group (hazard ratio, 0.74; 95% CI, 0.65 to 0.85; P<0.001). ' +
  'A first worsening heart failure event occurred in 237 patients (10.0%) and 326 patients (13.7%) (hazard ratio, 0.70; 95% CI, 0.59 to 0.83). ' +
  'Death from cardiovascular causes occurred in 227 patients (9.6%) and 273 patients (11.5%) (hazard ratio, 0.82; 95% CI, 0.69 to 0.98); ' +
  'death from any cause occurred in 276 patients (11.6%) and 329 patients (13.9%) (hazard ratio, 0.83; 95% CI, 0.71 to 0.97).';

test('one paper sends one study to the bus, and re-sending replaces it', async () => {
  const server = http.createServer(async (req, res) => {
    const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    try { res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(await readFile(p)); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {});
  try {
    const page = await browser.newPage();
    await page.route(/^http:\/\/(127\.0\.0\.1|localhost):(8000|11434)\//, r => r.abort());
    await page.goto(`http://127.0.0.1:${server.address().port}/rct-extractor/`);
    await page.evaluate(() => localStorage.setItem('ma-studies-v1', JSON.stringify({ _schema: 'ma-studies-v1', _savedAt: 'x',
      studies: [{ label: 'Earlier trial', est: -0.1, se: 0.1 }] })));
    await page.check('#use-native');
    await page.fill('#text', ABSTRACT);
    await page.click('#btn-run');
    await page.waitForFunction(() => (window.LAST_EXTRACTIONS || []).length >= 4, null, { timeout: 10000 });
    assert.equal(await page.locator('input[name="pool-pick"]').count(), await page.evaluate(() => window.LAST_EXTRACTIONS.length));
    await page.fill('#study-label', 'DAPA-HF 2019');
    await page.evaluate(() => { window.Toast = window.Toast || { show() {} }; });
    await page.click('#btn-send-workbench');
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.resolve(); });
    await page.click('#btn-send-forest');
    const bus = await page.evaluate(() => JSON.parse(localStorage.getItem('ma-studies-v1')).studies);
    assert.deepEqual(bus.map(s => s.label), ['Earlier trial', 'DAPA-HF 2019']);
    assert.ok(Math.abs(bus[1].est - Math.log(0.74)) < 1e-12, 'the picked (first) estimate is the primary outcome');
    assert.ok(Math.abs(bus[1].se - (Math.log(0.85) - Math.log(0.65)) / (2 * 1.959963984540054)) < 1e-12);

    // Picking another row and sending again replaces the study, it does not add one.
    await page.locator('input[name="pool-pick"]').nth(2).check();
    await page.click('#btn-send-workbench');
    const bus2 = await page.evaluate(() => JSON.parse(localStorage.getItem('ma-studies-v1')).studies);
    assert.deepEqual(bus2.map(s => s.label), ['Earlier trial', 'DAPA-HF 2019']);
    assert.ok(Math.abs(bus2[1].est - Math.log(0.82)) < 1e-12);
  } finally {
    await browser.close();
    server.close();
  }
});

// Follow-up: the replace must follow the paper, not the label text.
//  (a) label left blank: the default label names the estimate, so picking another row
//      used to add a second study from the same paper;
//  (b) a label left over from the previous paper used to overwrite that paper's study.
test('blank label and a new paper: one study per paper, no other study overwritten', async () => {
  const server = http.createServer(async (req, res) => {
    const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    try { res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(await readFile(p)); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {});
  try {
    const page = await browser.newPage();
    await page.route(/^http:\/\/(127\.0\.0\.1|localhost):(8000|11434)\//, r => r.abort());
    await page.goto(`http://127.0.0.1:${server.address().port}/rct-extractor/`);
    await page.evaluate(() => localStorage.setItem('ma-studies-v1', JSON.stringify({ _schema: 'ma-studies-v1', _savedAt: 'x',
      studies: [{ label: 'Earlier trial', est: -0.1, se: 0.1 }] })));
    await page.evaluate(() => { window.Toast = window.Toast || { show() {} }; });
    const bus = () => page.evaluate(() => JSON.parse(localStorage.getItem('ma-studies-v1')).studies);
    await page.check('#use-native');
    await page.fill('#text', ABSTRACT);
    await page.click('#btn-run');
    await page.waitForFunction(() => (window.LAST_EXTRACTIONS || []).length >= 4, null, { timeout: 10000 });

    // (a) blank label, send, pick another row, send again: still one study from this paper.
    await page.click('#btn-send-workbench');
    await page.locator('input[name="pool-pick"]').nth(2).check();
    await page.click('#btn-send-workbench');
    let b = await bus();
    assert.equal(b.length, 2, 'one study for this paper: ' + JSON.stringify(b.map(s => s.label)));
    assert.ok(Math.abs(b[1].est - Math.log(0.82)) < 1e-12);

    // Name it, send: still one study, now under the typed label.
    await page.fill('#study-label', 'Trial A');
    await page.click('#btn-send-workbench');
    b = await bus();
    assert.deepEqual(b.map(s => s.label), ['Earlier trial', 'Trial A']);

    // (b) a second paper: the old label must not carry over and overwrite Trial A.
    await page.fill('#text', 'The primary outcome occurred in 300 and 320 patients (hazard ratio, 0.90; 95% CI, 0.80 to 1.01).');
    await page.click('#btn-run');
    await page.waitForFunction(() => (window.LAST_EXTRACTIONS || []).length === 1, null, { timeout: 10000 });
    await page.click('#btn-send-workbench');
    b = await bus();
    assert.equal(b.length, 3, JSON.stringify(b.map(s => s.label)));
    assert.equal(b[1].label, 'Trial A');
    assert.ok(Math.abs(b[1].est - Math.log(0.82)) < 1e-12, 'Trial A keeps its own estimate');
    assert.ok(Math.abs(b[2].est - Math.log(0.90)) < 1e-12);

    // Typing a label already used by another paper asks first; declining changes nothing.
    await page.fill('#study-label', 'Trial A');
    page.once('dialog', d => d.dismiss());
    await page.click('#btn-send-workbench');
    assert.deepEqual(await bus(), b);
  } finally {
    await browser.close();
    server.close();
  }
});

// Third round: (a) pressing Extract again on the same text is the same paper, so a re-send still
// replaces its study; (b) an estimate with a zero SE is not sent and must not delete the study
// this paper already sent (it used to empty the bus while the toast reported success).
test('re-extracting the same paper and a zero-SE pick keep one valid study', async () => {
  const server = http.createServer(async (req, res) => {
    const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    try { res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(await readFile(p)); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {});
  try {
    const page = await browser.newPage();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, GET, OPTIONS' };
    let apiOn = false;
    await page.route(/^http:\/\/(127\.0\.0\.1|localhost):(8000|11434)\//, r => {
      if (!apiOn) return r.abort();
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
      return r.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ extractions: [
        { effect_type: 'HR', point_estimate: 0.74, ci: { lower: 0.65, upper: 0.85 }, source_text: 'HR 0.74' },
        { effect_type: 'HR', point_estimate: 0.82, ci: { lower: 0.69, upper: 0.98 }, standard_error: 0, source_text: 'HR 0.82' }] }) });
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/rct-extractor/`);
    await page.evaluate(() => { localStorage.setItem('ma-studies-v1', JSON.stringify({ _schema: 'ma-studies-v1', _savedAt: 'x', studies: [] }));
      window.Toast = window.Toast || { show() {} }; });
    const bus = () => page.evaluate(() => JSON.parse(localStorage.getItem('ma-studies-v1')).studies);

    // (a) native extraction, typed label, send; Extract again on unchanged text; send again.
    await page.check('#use-native');
    await page.fill('#text', ABSTRACT);
    await page.click('#btn-run');
    await page.waitForFunction(() => (window.LAST_EXTRACTIONS || []).length >= 4, null, { timeout: 10000 });
    await page.fill('#study-label', 'DAPA-HF 2019');
    await page.click('#btn-send-workbench');
    await page.evaluate(() => { window.LAST_EXTRACTIONS = null; });
    await page.click('#btn-run');
    await page.waitForFunction(() => (window.LAST_EXTRACTIONS || []).length >= 4, null, { timeout: 10000 });
    await page.click('#btn-send-workbench');
    let b = await bus();
    assert.equal(b.length, 1, 'same paper extracted twice is one study: ' + JSON.stringify(b.map(s => s.label)));
    assert.ok(Math.abs(b[0].est - Math.log(0.74)) < 1e-12);

    // (b) a new paper from the API: the second row carries a malformed SE of 0.
    await page.evaluate(() => localStorage.setItem('ma-studies-v1', JSON.stringify({ _schema: 'ma-studies-v1', _savedAt: 'x', studies: [] })));
    apiOn = true;
    await page.uncheck('#use-native');
    await page.fill('#text', 'Another paper. HR 0.74 (0.65 to 0.85); HR 0.82 (0.69 to 0.98).');
    await page.evaluate(() => { window.LAST_EXTRACTIONS = null; });
    await page.click('#btn-run');
    await page.waitForFunction(() => (window.LAST_EXTRACTIONS || []).length === 2, null, { timeout: 10000 });
    await page.fill('#study-label', 'Trial A');
    await page.click('#btn-send-workbench');
    b = await bus();
    assert.deepEqual(b.map(s => s.label), ['Trial A']);
    const pickable = await page.locator('input[name="pool-pick"]').count();
    if (pickable > 1) { await page.locator('input[name="pool-pick"]').nth(1).check(); await page.click('#btn-send-workbench'); }
    b = await bus();
    assert.equal(b.length, 1, 'Trial A is still on the bus: ' + JSON.stringify(b));
    assert.equal(b[0].label, 'Trial A');
    assert.ok(Number.isFinite(b[0].se) && b[0].se > 0, 'a positive SE is sent');
  } finally {
    await browser.close();
    server.close();
  }
});

// Fourth round: going back to a paper after extracting another one is still that paper. Its study is
// replaced (and its label offered again), not added a second time.
test('revisiting a paper after another one replaces its study', async () => {
  const server = http.createServer(async (req, res) => {
    const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    try { res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(await readFile(p)); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {});
  try {
    const page = await browser.newPage();
    await page.route(/^http:\/\/(127\.0\.0\.1|localhost):(8000|11434)\//, r => r.abort());
    await page.goto(`http://127.0.0.1:${server.address().port}/rct-extractor/`);
    await page.evaluate(() => { localStorage.setItem('ma-studies-v1', JSON.stringify({ _schema: 'ma-studies-v1', _savedAt: 'x', studies: [] }));
      window.Toast = window.Toast || { show() {} }; });
    const bus = () => page.evaluate(() => JSON.parse(localStorage.getItem('ma-studies-v1')).studies);
    const extract = async (text, n) => {
      await page.evaluate(() => { window.LAST_EXTRACTIONS = null; });
      await page.fill('#text', text);
      await page.click('#btn-run');
      await page.waitForFunction(k => (window.LAST_EXTRACTIONS || []).length === k, n, { timeout: 10000 });
    };
    await page.check('#use-native');
    const A = 'The primary outcome occurred in 386 and 502 patients (hazard ratio, 0.74; 95% CI, 0.65 to 0.85). ' +
      'Death occurred in 227 and 273 patients (hazard ratio, 0.82; 95% CI, 0.69 to 0.98).';
    await extract(A, 2);
    await page.fill('#study-label', 'Trial A');
    await page.click('#btn-send-workbench');
    await extract('The primary outcome occurred in 300 and 320 patients (hazard ratio, 0.90; 95% CI, 0.80 to 1.01).', 1);
    await page.fill('#study-label', 'Trial B');
    await page.click('#btn-send-workbench');
    await extract(A, 2);
    assert.equal(await page.inputValue('#study-label'), 'Trial A', "the paper's label is offered again");
    await page.click('#btn-send-workbench');
    const b = await bus();
    assert.deepEqual(b.map(s => s.label).sort(), ['Trial A', 'Trial B'], JSON.stringify(b.map(s => s.label)));
    assert.ok(Math.abs(b.find(s => s.label === 'Trial A').est - Math.log(0.74)) < 1e-12);

    // Fifth round: paper B takes over the label "Trial A" (confirmed). Paper A no longer owns it, so
    // sending A again under a new label must not delete B's study.
    await page.evaluate(() => localStorage.setItem('ma-studies-v1', JSON.stringify({ _schema: 'ma-studies-v1', _savedAt: 'x', studies: [] })));
    await extract('The primary outcome occurred in 300 and 320 patients (hazard ratio, 0.90; 95% CI, 0.80 to 1.01).', 1);
    await page.evaluate(() => localStorage.setItem('ma-studies-v1', JSON.stringify({ _schema: 'ma-studies-v1', _savedAt: 'x', studies: [] })));
    await extract(A, 2);
    await page.fill('#study-label', 'Trial A');
    await page.click('#btn-send-workbench');
    await extract('The primary outcome occurred in 300 and 320 patients (hazard ratio, 0.90; 95% CI, 0.80 to 1.01).', 1);
    await page.fill('#study-label', 'Trial A');
    page.once('dialog', d => d.accept());
    await page.click('#btn-send-workbench');
    await extract(A, 2);
    await page.fill('#study-label', 'Recovered A');
    await page.click('#btn-send-workbench');
    const c = await bus();
    assert.deepEqual(c.map(s => s.label).sort(), ['Recovered A', 'Trial A'], JSON.stringify(c.map(s => s.label)));
    assert.ok(Math.abs(c.find(s => s.label === 'Trial A').est - Math.log(0.90)) < 1e-12, "B keeps the label it took over");
  } finally {
    await browser.close();
    server.close();
  }
});

// Sixth round: what a paper sent is remembered in localStorage, so (a) after a reload, the same paper
// sent with a blank label replaces its study instead of adding a copy, and (b) a label another tab
// has taken over is no longer this paper's to replace, so that tab's study is kept.
test('reload and a second tab: one study per paper, no study lost', async () => {
  const server = http.createServer(async (req, res) => {
    const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    try { res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(await readFile(p)); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {});
  try {
    const context = await browser.newContext();
    const url = `http://127.0.0.1:${server.address().port}/rct-extractor/`;
    const open = async () => {
      const page = await context.newPage();
      await page.route(/^http:\/\/(127\.0\.0\.1|localhost):(8000|11434)\//, r => r.abort());
      await page.goto(url);
      await page.evaluate(() => { window.Toast = window.Toast || { show() {} }; });
      await page.check('#use-native');
      return page;
    };
    const extract = async (page, text, n) => {
      await page.evaluate(() => { window.LAST_EXTRACTIONS = null; });
      await page.fill('#text', text);
      await page.click('#btn-run');
      await page.waitForFunction(k => (window.LAST_EXTRACTIONS || []).length === k, n, { timeout: 10000 });
    };
    const A = 'HR 0.74; 95% CI 0.65 to 0.85. HR 0.82; 95% CI 0.69 to 0.98.';
    const B = 'HR 0.90; 95% CI 0.80 to 1.01.';
    let p1 = await open();
    await p1.evaluate(() => localStorage.setItem('ma-studies-v1', JSON.stringify({ _schema: 'ma-studies-v1', _savedAt: 'x', studies: [] })));
    const bus = () => p1.evaluate(() => JSON.parse(localStorage.getItem('ma-studies-v1')).studies);
    await extract(p1, A, 2);
    await p1.fill('#study-label', 'Trial A');
    await p1.click('#btn-send-workbench');
    // (a) reload, same paper, label cleared
    await p1.reload();
    await p1.evaluate(() => { window.Toast = window.Toast || { show() {} }; });
    await p1.check('#use-native');
    await extract(p1, A, 2);
    await p1.fill('#study-label', '');
    await p1.click('#btn-send-workbench');
    let b = await bus();
    assert.equal(b.length, 1, JSON.stringify(b.map(s => s.label)));
    assert.ok(Math.abs(b[0].est - Math.log(0.74)) < 1e-12);
    // (b) tab 2 takes the label "Trial A" for paper B; tab 1 then sends A as "Recovered A"
    await p1.evaluate(() => localStorage.setItem('ma-studies-v1', JSON.stringify({ _schema: 'ma-studies-v1', _savedAt: 'x', studies: [] })));
    await extract(p1, 'HR 0.70; 95% CI 0.59 to 0.83.', 1);
    await extract(p1, A, 2);
    await p1.fill('#study-label', 'Trial A');
    await p1.click('#btn-send-workbench');
    const p2 = await open();
    await extract(p2, B, 1);
    await p2.fill('#study-label', 'Trial A');
    p2.once('dialog', d => d.accept());
    await p2.click('#btn-send-workbench');
    await p1.fill('#study-label', 'Recovered A');
    await p1.click('#btn-send-workbench');
    b = await bus();
    assert.deepEqual(b.map(s => s.label).sort(), ['Recovered A', 'Trial A'], JSON.stringify(b.map(s => s.label)));
    assert.ok(Math.abs(b.find(s => s.label === 'Trial A').est - Math.log(0.90)) < 1e-12, "tab 2's study keeps its label");
  } finally {
    await browser.close();
    server.close();
  }
});
