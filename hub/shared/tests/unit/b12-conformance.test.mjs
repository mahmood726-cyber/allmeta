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
  lowDomains: ['QUADAS-2', 'rule: all signalling questions Yes -> Low in every domain'],
  responses: ['RoB 2', 'response options Y PY PN N NI'],
  applicability: ['QUADAS-2', 'applicability concerns offered for domains 1-3'],
  items: ['PRISMA 2020 checklist', 'items 1-27 present (published: 27 items, 42 with sub-items)'],
  colours: ['Traffic light (robvis)', 'colours green / yellow / red'],
  lowSymbol: ['Traffic light (robvis)', 'symbol for low (robvis: +)'],
  robinsE: ['ROBINS-E', 'judgement names Low / Some concerns / High / Very high'],
  robinsI: ['ROBINS-I', 'judgement names Low / Moderate / Serious / Critical'],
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
        if (pg.url().includes('/robins-e/')) {
          await pg.evaluate(() => document.querySelectorAll('input[value="Y"]').forEach(i => i.checked = true));
          await pg.locator('#btn-eval').click();
          observed.judgments = await pg.locator('#summary .chip').allTextContents();
          observed.legend = await pg.locator('#traffic circle[r="7"] + text').allTextContents();
        }
        if (pg.url().includes('/quadas-2/')) observed.appDomains = await pg.locator('select[data-judge="app"]').evaluateAll(ss => ss.map(s => s.dataset.domain));
        if (pg.url().includes('/prisma-checklist/')) observed.itemIds = await pg.locator('select[data-field="status"]').evaluateAll(ss => ss.map(s => s.dataset.num));
        if (pg.url().includes('/prisma-flow/')) observed.flowSvgs = await pg.locator('#svg-host svg').count();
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
    require: Object.assign(name => name === 'playwright' || name === require.resolve('playwright') ? pw : name === 'fs'
      ? { ...fs, writeFileSync: (_path, json) => { rows = JSON.parse(json); } } : require(name), { resolve: require.resolve }),
    __dirname: join(root, 'validation/series-b10-b12'),
    process: { argv: ['node', 'b12-conformance.cjs', scratch.replaceAll('\\', '/'), 'unused.json'] },
    console: { table() {}, log() {} },
  });
  assert.equal(rows.length, 53);
  return { observed, rows, check: key => {
    const [instrument, check] = checks[key];
    const row = rows.find(r => r.instrument === instrument && r.check === check);
    assert.ok(row, `missing check: ${check}`);
    return row;
  } };
}

test('unmodified pages pass every targeted check (corrected ROBINS-E scale on main)', async () => {
  const result = await run();
  for (const key of Object.keys(checks)) assert.equal(result.check(key).pass, true, key);
  assert.equal(result.observed.flowSvgs, 1);
  const flow = result.rows.filter(r => r.instrument === 'PRISMA flow (PRISMA2020)');
  assert.equal(flow.length, 10);
  assert.ok(flow.every(r => r.pass));
});

for (const [name, mutation] of [
  ['missing SVG', s => s.replace('svgHost.innerHTML = svg;', 'svgHost.innerHTML = "";')],
  ['hidden SVG', s => s.replace('</style>', '#svg-host svg { display: none; }\n</style>')],
  ['hidden SVG labels', s => s.replace('</style>', '#svg-host svg text { visibility: hidden; }\n</style>')],
]) {
  test(`PRISMA flow: reject ${name} despite unchanged input labels`, async () => {
    const result = await run('prisma-flow', mutation);
    assert.equal(result.observed.flowSvgs, name === 'missing SVG' ? 0 : 1);
    const flow = result.rows.filter(r => r.instrument === 'PRISMA flow (PRISMA2020)');
    assert.equal(flow.length, 10);
    assert.ok(flow.every(r => !r.pass), JSON.stringify(flow));
  });
}

test('PRISMA flow: reject a missing diagram label despite its unchanged form field', async () => {
  const result = await run('prisma-flow', s => s.replace('["Records screened",', '["Wrong label",'));
  const flow = result.rows.filter(r => r.instrument === 'PRISMA flow (PRISMA2020)');
  assert.equal(flow.filter(r => !r.pass).length, 1);
  assert.match(flow.find(r => !r.pass).check, /Records screened/);
});

// Negative control only: re-inject the superseded ROBINS-E labels (the page used to show
// Moderate / Serious / Critical). The corrected page must pass; these must not.
const LEGACY_NAMES = '{ low: "Low", mod: "Moderate", ser: "Serious", crit: "Critical", ni: "No information" }';
const legacyScale = s => s.replace(/const NAMES = \{[^}]*\};/, `const NAMES = ${LEGACY_NAMES};`);

test('ROBINS-E: prose-only Some concerns cannot conceal legacy rendered judgments', async () => {
  const result = await run('robins-e', s => legacyScale(s).replace('</body>', '<p>Some concerns</p></body>'));
  assert.ok(result.observed.judgments.includes('Moderate'));
  assert.ok(result.observed.judgments.includes('Serious'));
  assert.ok(result.observed.legend.includes('Critical'));
  assert.equal(result.check('robinsE').pass, false);
});

test('ROBINS-E: exact corrected rendered scale passes on the unmodified page', async () => {
  const result = await run('robins-e', s => s.replace('</body>', '<p>Moderate Serious Critical (legacy names in prose only)</p></body>'));
  assert.deepEqual(result.observed.legend, ['Low', 'Some concerns', 'High', 'Very high', 'No information']);
  assert.equal(result.check('robinsE').pass, true);
});

for (const [name, mutate] of [
  ['correct legend with incorrect summary judgments', s => s.replace('const names = NAMES;', `const names = ${LEGACY_NAMES};`)],
  ['correct summary judgments with incorrect legend', s => s.replace('.map(k => [k, NAMES[k]])', `.map(k => [k, ${LEGACY_NAMES}[k]])`)],
  ['Very high cannot stand in for High', s => s.replaceAll('"High"', '"Very high"')],
  ['missing rendered summary judgments', s => s.replace('host.innerHTML = __hostParts.join("");', 'host.innerHTML = "";')],
]) {
  test(`ROBINS-E: reject ${name}`, async () => {
    const result = await run('robins-e', s => {
      const mutated = mutate(s);
      assert.notEqual(mutated, s, 'negative control must apply');
      return mutated;
    });
    assert.equal(result.check('robinsE').pass, false);
  });
}

test('review: reject incorrect rendered symbols despite unchanged LETTERS constants', async () => {
  const result = await run('rob-traffic-light', s => s.replace('const glyph = tool.symbols[rating];', 'const glyph = "!";'));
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
  const result = await run('rob-traffic-light', s => s.replaceAll('#02C100', '#0000ff').replaceAll('#E2DF07', '#ff0000').replaceAll('#BF0000', '#eeeeee'));
  for (const colour of ['rgb(0, 0, 255)', 'rgb(255, 0, 0)', 'rgb(238, 238, 238)']) assert.ok(result.observed.fills.includes(colour));
  assert.equal(result.check('colours').pass, false);
});

test('traffic light: reject rendered colour overrides even with unchanged palette constants', async () => {
  const result = await run('rob-traffic-light', s => s.replace('</style>', '#svg-host circle { fill: blue !important; }\n</style>'));
  assert.ok(result.observed.fills.length > 0);
  assert.ok(result.observed.fills.every(c => c === 'rgb(0, 0, 255)'));
  assert.equal(result.check('colours').pass, false);
});

for (const css of ['#svg-host { display: none !important; }', '#svg-host { opacity: 0; }',
  '#svg-host svg { visibility: hidden; }', '#svg-host circle { display: none; }']) {
  test(`traffic light: reject invisible chart marks (${css})`, async () => {
    const result = await run('rob-traffic-light', s => s.replace('</style>', `${css}\n</style>`));
    assert.equal(result.observed.glyphs.length, 3, 'glyphs still exist in the DOM');
    assert.equal(result.check('lowSymbol').pass, false);
    assert.equal(result.check('colours').pass, false);
  });
}

test('traffic light: reject invisible glyphs while retaining visible palette evidence', async () => {
  const result = await run('rob-traffic-light', s => s.replace('</style>', '#svg-host circle + text { opacity: 0; }\n</style>'));
  assert.equal(result.check('lowSymbol').pass, false);
  assert.equal(result.check('colours').pass, true);
});

// Mutate the real hook after initialization, retaining non-Low answers so the
// other anchor checks cannot mask a vacuous pass for the all-Yes case.
for (const missing of [null, 'D1', 'D2', 'D3', 'D4']) {
  test(`review QUADAS: reject missing Low results (${missing ?? 'all domains'})`, async () => {
    const result = await run('quadas-2', s => s.replace('</body>', `<script>
      const originalQuadas = window.__almQuadas;
      window.__almQuadas = answers => Object.fromEntries(
        Object.entries(originalQuadas(answers)).filter(([domain, value]) =>
          value !== 'low' || (${JSON.stringify(missing)} !== null && domain !== ${JSON.stringify(missing)})));
    </script></body>`));
    assert.equal(result.check('lowDomains').pass, false, JSON.stringify(result.check('lowDomains')));
  });
}

for (const [name, mutation] of [
  ['only Yes remains', `document.querySelectorAll('input[name="D1-1.1"]').forEach(i => { if (i.value !== 'Y') i.remove(); });`],
  ['all radios missing', `document.querySelectorAll('input[name="D1-1.1"]').forEach(i => i.remove());`],
  ['disabled choice', `document.querySelector('input[name="D1-1.1"][value="PN"]').disabled = true;`],
  ['disabled question', `document.querySelector('input[name="D1-1.1"]').closest('fieldset').disabled = true;`],
  ['hidden choice', `document.querySelector('input[name="D1-1.1"][value="NI"]').closest('label').style.display = 'none';`],
]) {
  test(`review RoB 2: reject question 1.1 with ${name}`, async () => {
    const result = await run('rob2', s => s.replace('</body>', `<script>${mutation}</script></body>`));
    assert.equal(result.check('responses').pass, false, JSON.stringify(result.check('responses')));
  });
}

for (const [app, key, selectors] of [
  ['rob2', 'responses', ['fieldset.q label', 'fieldset.q .opts']],
  ['quadas-2', 'applicability', ['select[data-judge="app"]', 'body']],
  ['robins-i', 'robinsI', ['#summary .chip', '#summary', '#traffic circle[r="7"] + text', '#traffic']],
]) {
  for (const selector of selectors) {
    test(`opacity: ${app} rejects transparent evidence (${selector})`, async () => {
      const result = await run(app, s => s.replace('</style>', `${selector} { opacity: 0 !important; }\n</style>`));
      assert.equal(result.check(key).pass, false, JSON.stringify(result.check(key)));
    });
  }
}
