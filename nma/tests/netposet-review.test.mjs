import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const N = require('../netposet-panel.js');
const run = text => { const d = N.parse(text); return N.poset(d.P, d); };
const constant = 't A B C\nx 0.1 0.2 0.3\ny 0.1 0.5 0.4\nz 0.1 0.8 0.9';
const hashName = 't A B\n#1 0.9 0.9\nB 0.7 0.7\nC 0.5 0.5';
const nearlyTied = 't X Y Z\nA 0.3 0 1\nB 0.30000000000000016 0.5 0.5\nC 0.3000000000000003 1 0';
const missingHeader = 'A 0.9 NA\nB 0.7 0.8\nC 0.5 0.6';

test('nearly tied PCA has one component and centred scores, matching R prcomp', () => {
  // R 4.6.0: prcomp(P, scale=TRUE) gives sdev = c(sqrt(3), 0, 0)
  // and PC1 = c(-sqrt(3), 0, sqrt(3)), up to sign.
  const { P } = N.parse(nearlyTied);
  for (const order of [[0, 1, 2], [2, 1, 0], [1, 0, 2]]) {
    const pc = N.prcomp(order.map(i => P[i]));
    assert.ok(Math.abs(pc.sdev[0] - Math.sqrt(3)) < 1e-14, JSON.stringify(pc.sdev));
    assert.ok(pc.sdev.slice(1).every(sd => Math.abs(sd) < 1e-14));
    assert.equal(pc.center[0], P[1][0]);
    for (let i = 0; i < order.length; i++) {
      assert.ok(Math.abs(pc.x[i][0] - (order[i] - 1) * Math.sqrt(3)) < 1e-14);
      assert.ok(pc.x[i].slice(1).every(x => Math.abs(x) < 1e-14));
    }
  }
});

test('headerless rows with missing values are refused instead of dropping a treatment', () => {
  assert.throws(() => N.parse(missingHeader), e => e.refusal && /first line must name the outcomes/.test(e.message));
  for (const sep of [' ', '\t', ';', ',']) {
    for (const token of ['NA', 'na', 'NaN', '.', ...([';', ','].includes(sep) ? [''] : [])]) {
      for (const values of [['0.9', token], [token, '0.9'], [token, token]]) {
        const text = [['A', ...values], ['B', '0.7', '0.8'], ['C', '0.5', '0.6']].map(row => row.join(sep)).join('\n');
        assert.throws(() => N.parse(text), e => e.refusal && /first line must name the outcomes/.test(e.message), text);
        const d = N.parse(['t', 'X', 'Y'].join(sep) + '\n' + text);
        assert.deepEqual(d.treatments, ['A', 'B', 'C']);
        assert.deepEqual(d.P[0], values.map(v => v === '0.9' ? 0.9 : NaN));
      }
    }
  }
});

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

test('PCA caption describes a sign convention without implying treatment benefit', async t => {
  const { P, treatments } = N.parse(N.EXAMPLE);
  const rt = treatments.indexOf('RT'), ic = treatments.indexOf('IC-RT');
  assert.ok(P[ic].every((v, k) => v > P[rt][k]));
  const page = await open(t);
  await page.getByRole('button', { name: 'Load ranking example', exact: true }).click();
  await page.locator('#np-run').click();
  await page.locator('#np-x').selectOption('pc');
  const score = async name => Number(await page.locator(`#np-scatter circle[data-treatment="${name}"]`).getAttribute('data-x'));
  assert.ok(await score('IC-RT') < await score('RT'));
  const caption = await page.locator('#np-scatter-cap').textContent();
  assert.doesNotMatch(caption, /larger values go with larger scores/);
  assert.match(caption, /loadings sum to a nonnegative value/);
  assert.match(caption, /scores do not rank treatment benefit/);
});

test('PCA documentation describes the sign convention without a direction claim', () => {
  const doc = readFileSync(new URL('../validate/README-netposet.md', import.meta.url), 'utf8');
  assert.doesNotMatch(doc, /larger ranking values go with larger scores/);
  assert.match(doc, /loadings sum to a nonnegative value/);
  assert.match(doc, /scores do not rank treatment benefit/);
});

test('blank final delimited cells are missing values, including on the final line', () => {
  for (const sep of ['\t', ',', ';']) {
    for (const text of ['t\tA\tB\nx\t0.1\t\ny\t0.2\t0.3', 't\tA\tB\ny\t0.2\t0.3\nx\t0.1\t']) {
      const blank = text.replaceAll('\t', sep);
      const explicit = blank.replace(`x${sep}0.1${sep}`, `x${sep}0.1${sep}NA`);
      assert.deepEqual(run(blank), run(explicit));
    }
  }
  assert.deepEqual(N.parse('  t A B  \n  x 0.1 NA  \n  y 0.2 0.3  \n  '),
    N.parse('t A B\nx 0.1 NA\ny 0.2 0.3'));
  assert.throws(() => N.parse('t\tA\tB\nx\t0.1\ny\t0.2\t0.3'), /line 2 has 2 entries/);
});

test('browser plots nearly tied PCA without a spurious component', async t => {
  const page = await open(t);
  await calculate(page, nearlyTied);
  await page.locator('#np-x').selectOption('pc');
  const points = await page.locator('#np-scatter circle').evaluateAll(nodes => nodes.map(node => ({
    name: node.getAttribute('data-treatment'), x: Number(node.getAttribute('data-x')), y: Number(node.getAttribute('data-y'))
  })));
  assert.deepEqual(points.map(p => p.name), ['A', 'B', 'C']);
  for (let i = 0; i < points.length; i++) {
    assert.ok(Math.abs(points[i].x) < 1e-14, JSON.stringify(points[i]));
    assert.ok(Math.abs(points[i].y - (i - 1) * Math.sqrt(3)) < 1e-14);
  }
});

test('browser does not magnify rank-one PCA roundoff into horizontal separation', async t => {
  const page = await open(t);
  const rows = ['A 0.1 0.1 0.1', 'B 0.2 0.2 0.2', 'C 0.3 0.3 0.3'];
  for (const input of [rows, [...rows].reverse(), [rows[1], rows[0], rows[2]], rows.slice(0, 2)]) {
    await calculate(page, 't X Y Z\n' + input.join('\n'));
    await page.locator('#np-x').selectOption('pc');
    const points = await page.locator('#np-scatter circle').evaluateAll(nodes => nodes.map(node => ({
      x: Number(node.getAttribute('data-x')), cx: Number(node.getAttribute('cx')), cy: Number(node.getAttribute('cy'))
    })));
    assert.equal(points.length, input.length);
    assert.ok(points.every(p => Math.abs(p.x) < 1e-14), JSON.stringify(points));
    const span = key => Math.max(...points.map(p => p[key])) - Math.min(...points.map(p => p[key]));
    assert.ok(span('cx') < 0.01, `Numerically zero PC2 spans ${span('cx')} SVG units`);
    assert.ok(span('cy') > 300, 'PC1 should retain its vertical separation');
    const edges = await page.locator('#np-scatter line[data-from]').evaluateAll(nodes => nodes.map(node => [
      Number(node.getAttribute('x1')), Number(node.getAttribute('x2'))
    ]));
    assert.equal(edges.length, input.length - 1);
    assert.ok(edges.every(([x1, x2]) => Math.abs(x1 - x2) < 0.01));
  }
});

test('browser retains a small genuine second PCA component', async t => {
  const page = await open(t);
  await calculate(page, 't X Y Z\nA 0.1 0.1 0.1\nB 0.2 0.2000000001 0.2\nC 0.3 0.3 0.3');
  await page.locator('#np-x').selectOption('pc');
  const points = await page.locator('#np-scatter circle').evaluateAll(nodes => nodes.map(node => ({
    x: Number(node.getAttribute('data-x')), cx: Number(node.getAttribute('cx'))
  })));
  assert.equal(points.length, 3);
  const magnitude = Math.max(...points.map(p => Math.abs(p.x)));
  assert.ok(magnitude > 1e-12 && magnitude < 1e-8, JSON.stringify(points));
  assert.ok(Math.max(...points.map(p => p.cx)) - Math.min(...points.map(p => p.cx)) > 300);
});

test('browser refuses a missing header with NA and recovers all treatments with a header', async t => {
  const page = await open(t);
  await calculate(page, N.EXAMPLE);
  await calculate(page, missingHeader);
  assert.match(await page.locator('#np-status').textContent(), /Not calculated:.*first line must name the outcomes/);
  assert.equal(await page.locator('#np-csv').isDisabled(), true);
  assert.equal(await page.locator('#np-body').isVisible(), false);
  await calculate(page, 't X Y\n' + missingHeader);
  assert.equal(await page.locator('#np-status').textContent(), 'Calculated for 3 treatments and 2 outcomes.');
  assert.equal(await page.locator('#np-body tr[data-treatment="A"]').count(), 1);
  assert.match(await page.locator('#np-summary').textContent(), /Not comparable \(missing value\): A\./);
});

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
