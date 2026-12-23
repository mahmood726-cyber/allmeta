import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(new URL('../../hub/shared/tests/package.json', import.meta.url))('playwright');
const root = new URL('../../', import.meta.url);
const origin = 'http://127.0.0.1:8000';
let browser;
before(async () => { browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined }); });
after(async () => { await browser?.close(); });

async function withPage(run) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  // Serve this checkout from disk through interception; no network requests escape.
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const file = new URL('.' + url.pathname, root);
    if (!file.href.startsWith(root.href)) return route.abort();
    try {
      const contentType = file.pathname.endsWith('.js') ? 'application/javascript'
        : file.pathname.endsWith('.css') ? 'text/css' : file.pathname.endsWith('.json') ? 'application/json' : 'text/html';
      await route.fulfill({ body: readFileSync(file), contentType });
    } catch { await route.fulfill({ status: 404, body: '' }); }
  });
  try {
    const page = await context.newPage();
    await page.goto(origin + '/influence/index.html');
    await page.locator('#body tr').first().waitFor();
    await run(page);
  } finally { await context.close(); }
}

for (const [name, input] of [
  ['thousands separators', '1,234, 0.5\n1,100, 0.4\n1,300, 0.6'],
  ['decimal commas', '0,25, 0.08\n0,18, 0.10\n0,40, 0.15'],
]) {
  test(`unlabeled ${name} produce a visible ambiguity warning`, async () => withPage(async page => {
    await page.locator('#src').fill(input);
    await page.locator('#btn-run').click();
    const warning = page.locator('#input-warn');
    assert.equal(await warning.isVisible(), true, `silent interpretation of ${input}`);
    const text = await warning.textContent();
    for (const line of [1, 2, 3]) assert.match(text, new RegExp(`line ${line} has 3 comma-separated fields`));
    assert.match(text, /decimal comma or a thousands separator/);
  }));
}

test('ordinary unlabeled rows stay warning-free; numeric labels are retained with a warning', async () => withPage(async page => {
  await page.locator('#src').fill('0.25, 0.08\n0.18, 0.10\n0.40, 0.15');
  await page.locator('#btn-run').click();
  assert.equal(await page.locator('#input-warn').isVisible(), false);
  await page.locator('#src').fill('0.25, 0.08, 2020\n0.18, 0.10, Jones\n0.40, 0.15, Khan');
  await page.locator('#btn-run').click();
  assert.equal(await page.locator('#body td.study').first().textContent(), '2020');
  assert.equal(await page.locator('#input-warn').isVisible(), true);
}));

for (const label of ['国际多中心随机对照研究'.repeat(5), 'W'.repeat(48)]) {
  test(`forest contains rendered wide label ${label.slice(0, 8)}`, async () => withPage(async page => {
    const lines = (await page.locator('#src').inputValue()).split('\n').slice(0, 4);
    lines[0] = lines[0].split(',').slice(0, 2).join(',') + ', ' + label;
    await page.locator('#src').fill(lines.join('\n'));
    await page.locator('#btn-run').click();
    const bounds = await page.locator('#loo-plot').evaluate(svg => {
      const box = svg.viewBox.baseVal;
      return [...svg.querySelectorAll('g[data-i] > text')].map(t => {
        const b = t.getBBox();
        return { left: b.x - box.x, right: box.x + box.width - (b.x + b.width) };
      });
    });
    for (const b of bounds) assert.ok(b.left >= 0 && b.right >= 0, JSON.stringify(b));
    if ([...label].length > 48) {
      assert.equal(await page.locator('#loo-plot g[data-i="0"] text title').textContent(), 'Drop ' + label);
    }
  }));
}

test('documented influence E2E coverage matches the selector and reference methods', async () => {
  const html = readFileSync(new URL('influence/index.html', root), 'utf8');
  const spec = readFileSync(new URL('hub/shared/tests/influence-e2e.spec.mjs', root), 'utf8');
  const readme = readFileSync(new URL('influence/README.md', root), 'utf8');
  const selector = html.match(/<select id="infest-method"[\s\S]*?<\/select>/)[0];
  const methods = [...selector.matchAll(/value="([A-Z]+)"/g)].map(m => m[1]);
  const references = spec.match(/const DEF_EST = \{([\s\S]*?)\n\};/)[1];
  assert.deepEqual([...references.matchAll(/^  ([A-Z]+):/gm)].map(m => m[1]), methods);
  assert.ok(readme.includes('EE, DL, HE, HS, SJ, ML, REML, EB, PM'), 'README must state the actual E2E method coverage');
  assert.match(readme, /HSk is not offered or covered by this suite/);
});

for (const panel of ['infest', 'radre']) {
  for (const [name, input] of [
    ['thousands separators', '1,234, 0.5\n1,100, 0.4\n1,300, 0.6'],
    ['decimal commas', '0,25, 0.08\n0,18, 0.10\n0,40, 0.15'],
  ]) {
    test(`${panel} alone warns about ${name} and clears warnings after correction`, async () => withPage(async page => {
      await page.locator('#src').fill(input);
      await page.locator(`#${panel}-run`).click();
      assert.match(await page.locator(`#${panel}-status`).textContent(), /k = 3/);
      const warning = page.locator(`#${panel}-warn`);
      assert.equal(await warning.isVisible(), true, 'panel calculated ambiguous input without a warning');
      const text = await warning.textContent();
      for (const line of [1, 2, 3]) assert.match(text, new RegExp(`line ${line} has 3 comma-separated fields`));
      assert.match(text, /decimal comma or a thousands separator/);
      await page.locator('#src').fill('0.25, 0.08, Smith\n0.18, 0.10, Jones\n0.40, 0.15, Khan');
      await page.locator(`#${panel}-run`).click();
      assert.match(await page.locator(`#${panel}-status`).textContent(), /k = 3/);
      assert.equal(await warning.isVisible(), false);
    }));
  }
}

test('retained-study reruns preserve imported labels and numeric inputs', async () => withPage(async page => {
  const csv = 'study,yi,vi\n"Smith,",0.25,0.0064\n"""Jones""",0.18,0.01\nKhan,0.4,0.0225\nExclude,0.9,0.01';
  await page.locator('#alm-csv-mount input[type=file]').setInputFiles({
    name: 'retained-labels.csv', mimeType: 'text/csv', buffer: Buffer.from(csv),
  });
  await page.locator('#body td.study').filter({ hasText: /^Exclude$/ }).waitFor();
  const labels = ['Smith,', '"Jones"', 'Khan'];
  assert.deepEqual(await page.locator('#body td.study').allTextContents(), [...labels, 'Exclude']);
  const retained = await page.evaluate(() => window.__almValidatorStudies().slice(0, 3));
  await page.locator('#body input.excl').nth(3).check();
  await page.locator('#btn-excl-apply').click();
  assert.deepEqual(await page.locator('#body td.study').allTextContents(), labels);
  assert.deepEqual(await page.evaluate(() => window.__almValidatorStudies()), retained);
  assert.equal(await page.locator('#input-warn').isVisible(), false);
  await page.locator('#btn-run').click();
  assert.deepEqual(await page.evaluate(() => window.__almValidatorStudies()), retained);
}));

test('shared-bus loading preserves commas and quotes in study labels', async () => withPage(async page => {
  const studies = [
    { label: 'Smith,', est: 0.25, se: 0.08 },
    { label: '"Jones"', est: 0.18, se: 0.1 },
    { label: 'Khan', est: 0.4, se: 0.15 },
  ];
  assert.equal(await page.evaluate(rows => window.MaStudies.write(rows), studies), true);
  await page.locator('#btn-bus-load').click();
  assert.deepEqual(await page.evaluate(() => window.__almValidatorStudies()), studies);
}));

for (const label of ['Smith,', 'Smith,,', 'North,site "A",']) {
  test(`CSV upload preserves the decoded label ${JSON.stringify(label)} through reruns`, async () => withPage(async page => {
    const csv = `study,yi,vi\n"${label.replace(/"/g, '""')}",0.25,0.0064\nJones,0.18,0.01\nKhan,0.4,0.0225`;
    await page.locator('#alm-csv-mount input[type=file]').setInputFiles({
      name: 'quoted-label.csv', mimeType: 'text/csv', buffer: Buffer.from(csv),
    });
    // Wait for the file reader to finish by checking a second, unambiguous label.
    await page.locator('#body td.study').filter({ hasText: /^Jones$/ }).waitFor();
    assert.equal(await page.locator('#body td.study').first().textContent(), label);
    await page.locator('#btn-run').click();
    assert.equal(await page.locator('#body td.study').first().textContent(), label);
    await page.locator('#infest-run').click();
    assert.equal(await page.locator('#infest-body th').first().textContent(), label);
    await page.locator('#radre-run').click();
    assert.ok((await page.locator('#radre-r').textContent()).includes(label.replace(/"/g, '\\"')));
  }));
}
