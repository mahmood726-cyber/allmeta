import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const N = require('../netposet-panel.js');
const run = text => { const d = N.parse(text); return N.poset(d.P, d); };
const constant = 't A B C\nx 0.1 0.2 0.3\ny 0.1 0.5 0.4\nz 0.1 0.8 0.9';
const hashName = 't A B\n#1 0.9 0.9\nB 0.7 0.7\nC 0.5 0.5';

test('PCA refuses constant decimal columns before roundoff creates artificial variance', () => {
  const { P } = N.parse(constant);
  assert.throws(() => N.prcomp(P), e => e.refusal && /Outcome 1 has the same value/.test(e.message));
  for (const value of [0, 0.1, 0.3, 0.7, 1]) {
    assert.throws(() => N.prcomp([[0.2, value], [0.5, value], [0.8, value]]),
      e => e.refusal && /Outcome 2 has the same value/.test(e.message));
  }
});

test('PCA still accepts a genuinely varying column with a small scale', () => {
  const pc = N.prcomp([[0.1, 0.2], [0.1 + 1e-12, 0.5], [0.1 + 2e-12, 0.9]]);
  assert.ok(pc.scale[0] > 0 && pc.scale[0] < 1e-11);
  assert.ok(pc.sdev.every(Number.isFinite));
});

test('hash-prefixed treatment rows survive parsing, ordering, summary and CSV', () => {
  for (const sep of [' ', '\t', ';', ',']) {
    const r = run(hashName.replaceAll(' ', sep));
    assert.deepEqual(r.treatments, ['#1', 'B', 'C']);
    assert.deepEqual(r.top, [0]);
    assert.deepEqual(r.M, [[0, 1, 1], [0, 0, 1], [0, 0, 0]]);
    assert.match(N.summaryText(r), /3 treatments.*any other: #1\./);
    assert.ok(N.csv(r).includes('ranking,#1,A,0.9\n'));
  }
});

test('CSV guards the whole label when an expression starts with a negative number', () => {
  for (const name of ['-1+2', '-1/2', '-1e2+3', '-1\t+2', '=1+2', '+cmd', '@sum']) {
    const r = N.poset([[0.9, 0.9], [0.5, 0.5]], { treatments: [name, 'B'], outcomes: [name, 'A'] });
    const csv = N.csv(r);
    const guarded = `"'${name}"`;
    assert.ok(csv.includes(`ranking,${guarded},${guarded},0.9\n`), name);
    assert.ok(csv.includes(`at least as good on every outcome,${guarded},B,direct step\n`), name);
  }
});

test('CSV preserves whole numeric labels including negative decimals and exponents', () => {
  for (const name of ['-1', '-0.25', '-.25', '-1e-2', 'Plain']) {
    const r = N.poset([[0.9, 0.9], [0.5, 0.5]], { treatments: [name, 'B'] });
    assert.ok(N.csv(r).includes(`ranking,${name},A,0.9\n`), name);
  }
});

test('decimal-comma validation examines values, preserving tab-separated labels', () => {
  const r = run('t\tA\tB\nDrug 1,2\t0.9\t0.9\nB\t0.5\t0.5');
  assert.deepEqual(r.treatments, ['Drug 1,2', 'B']);
  assert.ok(N.csv(r).includes('ranking,"Drug 1,2",A,0.9\n'));
  assert.throws(() => N.parse('t\tA\tB\nDrug 1,2\t0,9\t0.9\nB\t0.5\t0.5'), /comma between digits/);
});

// Same offline browser approach as import-example-regressions.test.mjs.
async function open(t) {
  const { chromium } = createRequire(new URL('../../hub/shared/tests/package.json', import.meta.url))('playwright');
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const root = new URL('../../', import.meta.url), origin = 'http://127.0.0.1:8000';
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const file = new URL('.' + url.pathname, root);
    if (!file.href.startsWith(root.href)) return route.abort();
    try {
      const body = readFileSync(file);
      const contentType = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml' }[url.pathname.split('.').pop()] || 'application/octet-stream';
      await route.fulfill({ body, contentType });
    } catch { await route.fulfill({ status: 404, body: 'Not found' }); }
  });
  const page = await context.newPage();
  await page.goto(origin + '/nma/index.html');
  return page;
}
async function calculate(page, text) {
  await page.locator('#np-data').fill(text);
  await page.locator('#np-run').click();
}

test('Hasse diagram distinguishes missing data from unbeaten complete treatments', async t => {
  const page = await open(t);
  await calculate(page, 't A B\nIncomplete NA NA\nB 0.9 0.9\nC 0.5 0.5');
  const missing = page.locator('#np-hasse g[data-node="Incomplete"] rect');
  assert.equal(await missing.getAttribute('stroke-width'), '1');
  assert.equal(await missing.getAttribute('stroke-dasharray'), '4 3');
  assert.equal(await page.locator('#np-hasse g[data-node="B"] rect').getAttribute('stroke-width'), '2');
  assert.match(await page.locator('#np-hasse-cap').textContent(), /missing.*not comparable/i);
});

test('browser refuses constant-column PCA and retains hash names in downloaded CSV', async t => {
  const page = await open(t);
  await calculate(page, constant);
  assert.equal(await page.locator('#np-x option[value="pc"]').count(), 0);
  assert.match(await page.locator('#np-notes').textContent(), /No principal components: Outcome 1 has the same value/);
  await calculate(page, hashName + '\n-1+2 0.3 0.3');
  assert.match(await page.locator('#np-summary').textContent(), /4 treatments.*any other: #1\./);
  assert.equal(await page.locator('#np-body tr[data-treatment="#1"]').count(), 1);
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#np-csv').click()]);
  const csv = readFileSync(await download.path(), 'utf8');
  assert.ok(csv.includes('ranking,#1,A,0.9\n'));
  assert.ok(csv.includes('ranking,"\'-1+2",A,0.3\n'));
});
