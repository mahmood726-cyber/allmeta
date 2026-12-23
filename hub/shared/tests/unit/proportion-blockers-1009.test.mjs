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

// Read the existing source-backed fixture rather than duplicate its study records.
const spec = await readFile(new URL('hub/shared/tests/proportion-ma-e2e.spec.mjs', root), 'utf8');
const pritz = spec.match(/const PRITZ = `([^`]+)`;/)[1];

async function open(t) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  t.after(() => context.close());
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const path = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    const file = new URL(path, root);
    if (!file.href.startsWith(root.href)) return route.abort();
    const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json' };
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
async function axis(page, min, max) {
  for (const [edge, value] of [['min', min], ['max', max]]) {
    const field = page.locator(`#alm-axis-mount input[data-edge=${edge}]`);
    await field.fill(String(value));
    await field.press('Tab');
  }
}
async function clear(page) {
  await page.locator('#alm-undo-mount button[data-action=clear]').click();
  await page.locator('#alm-undo-mount button[value=confirm]').click();
  await page.waitForFunction(() => document.getElementById('src').value === '');
}
const saved = page => page.evaluate(() => ({
  url: window.alm.urlState.read(), draft: window.AlmAutosave.peek('proportion-ma'),
}));

for (const [name, min, max, edges] of [
  ['upper', 0.6, 0.8, ['right']],
  ['lower', 0.7, 0.9, ['left']],
  ['both', 0.7, 0.8, ['left', 'right']],
]) {
  test(`clipped pooled ${name} CI limits have arrows on screen and in SVG export`, async t => {
    const page = await open(t);
    await run(page, pritz);
    const fit = await page.evaluate(() => window._almLastPropMA());
    await axis(page, min, max);
    const inspect = svg => {
      const axis = svg.querySelector('.forest-axis');
      const diamond = svg.querySelector('polygon:not(.forest-arrow)');
      const points = diamond.getAttribute('points').trim().split(/\s+/).map(p => p.split(',').map(Number));
      const y = points[0][1];
      return {
        left: +axis.getAttribute('x1'), right: +axis.getAttribute('x2'), points,
        arrows: [...svg.querySelectorAll('.forest-arrow')].map(p => p.getAttribute('points').trim().split(/\s+/).map(p => p.split(',').map(Number))).filter(p => p[0][1] === y),
      };
    };
    const geometry = await page.locator('#forest').evaluate(inspect);
    assert.equal(geometry.arrows.length, edges.length, 'each truncated pooled limit needs an arrow');
    for (const edge of edges) assert.ok(geometry.arrows.some(p => p[0][0] === geometry[edge]));
    for (const p of [...geometry.points, ...geometry.arrows.flat()]) assert.ok(p[0] >= geometry.left && p[0] <= geometry.right);
    assert.deepEqual(await page.evaluate(() => window._almLastPropMA()), fit);
    await page.locator('#alm-plot-mount select').first().selectOption({ label: 'SVG' });
    const [download] = await Promise.all([
      page.waitForEvent('download'), page.getByRole('button', { name: 'Download Forest plot' }).click(),
    ]);
    const svg = await readFile(await download.path(), 'utf8');
    const exported = await page.evaluate(({ svg, inspect }) => {
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
      return (0, eval)('(' + inspect + ')')(doc.documentElement);
    }, { svg, inspect: inspect.toString() });
    assert.deepEqual(exported, geometry, 'export must retain truncation marks and clipped geometry');
  });
}

test('Clear immediately replaces persisted input; reload stays empty', async t => {
  const page = await open(t);
  await run(page, sample);
  await page.waitForFunction(src => window.AlmAutosave.peek('proportion-ma')?.values.src === src, sample);
  await clear(page);
  const state = await saved(page);
  assert.equal(state.url.src, '', 'share URL must encode an explicit empty input');
  assert.ok(!state.draft || state.draft.values.src === '', 'old draft must be removed or emptied immediately');
  await page.reload();
  assert.equal(await page.locator('#src').inputValue(), '');
  assert.equal(await page.evaluate(() => window._almLastPropMA()), null);
  assert.equal(await page.locator('#res-body tr.pooled-row').count(), 0);
});

test('Clear removes the saved draft but preserves Undo and its persistence', async t => {
  const page = await open(t);
  await run(page, sample);
  await page.waitForFunction(src => window.AlmAutosave.peek('proportion-ma')?.values.src === src, sample);
  await clear(page);
  assert.ok(!(await saved(page)).draft?.values.src, 'saved draft must not retain cleared studies');
  await page.locator('#alm-undo-mount button[data-action=undo]').click();
  assert.equal(await page.locator('#src').inputValue(), sample);
  assert.equal((await saved(page)).url.src, sample);
  assert.equal(await page.locator('#res-body tr.pooled-row').count(), 1);
  await page.waitForFunction(src => window.AlmAutosave.peek('proportion-ma')?.values.src === src, sample);
});

test('very narrow axes retain distinct tick labels inside the range', async t => {
  const page = await open(t);
  await axis(page, 0.080001, 0.080002);
  const labels = await page.locator('#forest .forest-tick-label').allTextContents();
  assert.ok(labels.length >= 2 && labels.length <= 7, JSON.stringify(labels));
  assert.equal(new Set(labels).size, labels.length);
  for (const label of labels) assert.ok(parseFloat(label) >= 8.0001 - 1e-9 && parseFloat(label) <= 8.0002 + 1e-9);
});

test('Clear confirmation describes the available Undo action', async t => {
  const page = await open(t);
  await page.locator('#alm-undo-mount button[data-action=clear]').click();
  const text = await page.locator('#alm-undo-mount dialog').textContent();
  assert.doesNotMatch(text, /cannot be undone/i);
  assert.match(text, /Undo/);
});

test('the Undo wording stays page-local: the shared module keeps its text for other pages', async () => {
  // gosh and cumulative-subgroup load hub/shared/reset-undo.js, and their frozen replay
  // manifests pin page text, so the shared default must not change.
  const shared = await readFile(new URL('hub/shared/reset-undo.js', root), 'utf8');
  assert.match(shared, /Clear all data\? This cannot be undone\./);
});

test('README states the actual matrix, parser limitation, Undo and tolerance coverage', async () => {
  const doc = await readFile(new URL('proportion-ma/README.md', root), 'utf8');
  const matrix = spec.slice(spec.indexOf('const R_PRITZ = ['), spec.indexOf('const errorsOf'));
  assert.equal([...matrix.matchAll(/\['(?:logit|ft|raw)',/g)].length, 15);
  assert.match(spec, /toContainText\('3\/12'\)/);
  assert.match(doc, /three transforms.*five estimators/i);
  assert.match(doc, /3\/12/);
  assert.match(doc, /no Redo/i);
  assert.match(doc, /rounded.*1e-9/s);
});
