import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = fileURLToPath(new URL('../../../../', import.meta.url));
const runner = fs.readFileSync(join(root, 'validation/series-b10-b12/b12-conformance.cjs'), 'utf8');
const apps = ['rob2', 'quadas-2', 'robins-i', 'robins-e', 'cerqual', 'prisma-checklist',
  'prisma-nma', 'rob-traffic-light', 'prisma-flow', 'thematic-synthesis'];
const originals = Object.fromEntries(apps.map(app => [app, fs.readFileSync(join(root, app, 'index.html'), 'utf8')]));
const checks = {
  applicability: ['QUADAS-2', 'applicability concerns offered for domains 1-3'],
  items: ['PRISMA 2020 checklist', 'items 1-27 present (published: 27 items, 42 with sub-items)'],
  colours: ['Traffic light (robvis)', 'colours green / yellow / red'],
  lowSymbol: ['Traffic light (robvis)', 'symbol for low (robvis: +)'],
};
let browser, scratch;

before(async () => {
  const dir = join(root, '.codex-scratch');
  fs.mkdirSync(dir, { recursive: true });
  scratch = fs.mkdtempSync(join(dir, 'b12-conformance-'));
  for (const app of apps) fs.mkdirSync(join(scratch, app));
  // Use the real pages and their local assets; no HTTP server or network access.
  for (const asset of ['shared/forced-colors.css', 'hub/app-style.css', 'shared/toast.js',
    'shared/glossary.js', 'hub/shared/a11y-landmarks.js', 'hub/shared/chart-export-auto.js']) {
    const dest = join(scratch, asset);
    fs.mkdirSync(join(dest, '..'), { recursive: true });
    fs.copyFileSync(join(root, asset), dest);
  }
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
});

// Execute the unchanged CLI in a VM only to supply its argv, capture its JSON,
// and close the browser in test teardown. All DOM operations use real Chromium.
async function run(app, mutate = s => s) {
  for (const name of apps) {
    const html = name === app ? mutate(originals[name]) : originals[name];
    if (name === app) assert.notEqual(html, originals[name], 'mutation must apply');
    fs.writeFileSync(join(scratch, name, 'index.html'), html);
  }
  let rows;
  const observed = {};
  const pw = { chromium: { launch: async () => ({
    newPage: async () => {
      const pg = await browser.newPage();
      await pg.route(/^https?:/, route => route.abort());
      const close = pg.close.bind(pg);
      pg.close = async () => {
        if (pg.url().includes('/quadas-2/')) observed.appDomains = await pg.locator('select[data-judge="app"]').evaluateAll(ss => ss.map(s => s.dataset.domain));
        if (pg.url().includes('/prisma-checklist/')) observed.itemIds = await pg.locator('select[data-field="status"]').evaluateAll(ss => ss.map(s => s.dataset.num));
        if (pg.url().includes('/rob-traffic-light/')) {
          observed.fills = await pg.locator('#svg-host circle').evaluateAll(cs => cs.map(c => getComputedStyle(c).fill));
          observed.glyphs = await pg.locator('#svg-host circle + text').allTextContents();
        }
        await close();
      };
      return pg;
    },
    close: async () => {},
  }) } };
  await runInNewContext(runner, {
    require: name => name === 'playwright' ? pw : name === 'fs'
      ? { ...fs, writeFileSync: (_path, json) => { rows = JSON.parse(json); } } : require(name),
    process: { argv: ['node', 'b12-conformance.cjs', scratch.replaceAll('\\', '/'), 'unused.json'] },
    console: { table() {}, log() {} },
  });
  assert.equal(rows.length, 53);
  return { observed, check: key => {
    const [instrument, check] = checks[key];
    const row = rows.find(r => r.instrument === instrument && r.check === check);
    assert.ok(row, `missing check: ${check}`);
    return row;
  } };
}

test('unmodified pages pass the targeted conformance checks', async () => {
  const result = await run();
  for (const key of Object.keys(checks)) assert.equal(result.check(key).pass, true, key);
});

test('review: reject incorrect rendered symbols despite unchanged LETTERS constants', async () => {
  const result = await run('rob-traffic-light', s => s.replace('const glyph = LETTERS[rating];', 'const glyph = "!";'));
  assert.deepEqual(result.observed.glyphs, ['!', '!', '!']);
  assert.equal(result.check('lowSymbol').found, '!');
  assert.equal(result.check('lowSymbol').pass, false);
});

test('QUADAS: reject all applicability selectors missing despite applicability prose', async () => {
  const result = await run('quadas-2', s => s.replaceAll('applicability: true', 'applicability: false'));
  assert.deepEqual(result.observed.appDomains, []);
  assert.equal(result.check('applicability').pass, false);
});

for (const domain of ['D1', 'D2', 'D3']) {
  test(`QUADAS: reject a missing applicability selector in ${domain}`, async () => {
    const result = await run('quadas-2', s => s.replace(new RegExp(`(id: "${domain}",[^\\n]+\\r?\\n\\s*applicability:) true`), '$1 false'));
    assert.equal(result.observed.appDomains.length, 2);
    assert.ok(!result.observed.appDomains.includes(domain));
    assert.equal(result.check('applicability').pass, false);
  });
}

for (const [from, to] of [['27', '28'], ['24c', '24d']]) {
  test(`PRISMA: reject ${from} replaced with ${to} despite unchanged counts`, async () => {
    const result = await run('prisma-checklist', s => s.replace(`["${from}",`, `["${to}",`));
    assert.equal(result.observed.itemIds.length, 42);
    assert.ok(result.observed.itemIds.includes(to));
    assert.ok(!result.observed.itemIds.includes(from));
    assert.equal(result.check('items').pass, false);
  });
}

test('traffic light: reject blue/red/grey despite matching old hex prefixes', async () => {
  const result = await run('rob-traffic-light', s => s.replaceAll('#14a550', '#0000ff').replaceAll('#f8c100', '#ff0000').replaceAll('#e03b3b', '#eeeeee'));
  for (const colour of ['rgb(0, 0, 255)', 'rgb(255, 0, 0)', 'rgb(238, 238, 238)']) assert.ok(result.observed.fills.includes(colour));
  assert.equal(result.check('colours').pass, false);
});

test('traffic light: reject rendered colour overrides even with unchanged palette constants', async () => {
  const result = await run('rob-traffic-light', s => s.replace('</style>', '#svg-host circle { fill: blue !important; }\n</style>'));
  assert.ok(result.observed.fills.length > 0);
  assert.ok(result.observed.fills.every(c => c === 'rgb(0, 0, 255)'));
  assert.equal(result.check('colours').pass, false);
});
