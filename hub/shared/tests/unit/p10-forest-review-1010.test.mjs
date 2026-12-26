import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('../../../../', import.meta.url);
const origin = 'http://127.0.0.1:8000';
const small = label => `${label}, 3, 500, 8, 500\nB, 1, 200, 5, 200\nC, 2, 100, 3, 100`;
let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });

async function open(t, label = 'A') {
  const page = await browser.newPage();
  t.after(() => page.close());
  // Fulfil local files only: neither the app nor this test may contact the network.
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const path = decodeURIComponent(url.pathname).replace(/^\//, '');
    try {
      const body = await readFile(new URL(path, root));
      const ext = path.split('.').pop();
      const contentType = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json' }[ext];
      await route.fulfill({ body, contentType: contentType || 'application/octet-stream' });
    } catch { await route.fulfill({ status: 404, body: '' }); }
  });
  await page.goto(`${origin}/mh-peto/index.html`);
  await page.locator('#src').fill(small(label));
  await page.locator('#btn-run').click();
  return page;
}

async function exportedForest(page) {
  await page.getByLabel('Format', { exact: true }).selectOption('svg');
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download Forest plot', exact: true }).click();
  const download = await pending;
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  const markup = Buffer.concat(chunks).toString('utf8');
  await page.evaluate(markup => {
    const svg = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
    svg.id = 'exported-forest';
    document.body.appendChild(document.importNode(svg, true));
  }, markup);
  return '#exported-forest';
}

for (const method of ['MH OR', 'Peto OR']) {
  for (const output of ['live', 'export']) {
    test(`pooled ${method} has both truncation arrows in ${output} SVG`, async t => {
      const page = await open(t);
      for (const [edge, value] of [['min', '0.2'], ['max', '0.8']]) {
        const input = page.locator(`[data-axis="x"][data-edge="${edge}"]`);
        await input.fill(value);
        await input.dispatchEvent('change');
      }
      const selector = output === 'live' ? '#forest' : await exportedForest(page);
      const row = await page.locator(selector).evaluate((svg, method) => {
        const label = [...svg.querySelectorAll('text')].find(n => n.textContent === method);
        const y = Number(label.getAttribute('y')) - 4;
        const points = p => p.getAttribute('points').trim().split(/\s+/).map(q => q.split(',').map(Number));
        const diamond = [...svg.querySelectorAll('polygon:not(.forest-arrow)')].find(p => points(p)[0][1] === y);
        const axis = svg.querySelector('.forest-axis');
        return {
          diamond: diamond && points(diamond),
          edges: [Number(axis.getAttribute('x1')), Number(axis.getAttribute('x2'))],
          arrows: [...svg.querySelectorAll('.forest-arrow')].map(points).filter(p => p[0][1] === y),
        };
      }, method);
      assert.ok(row.diamond, `${method}: visible pooled diamond`);
      assert.deepEqual([row.diamond[0][0], row.diamond[2][0]], row.edges, 'CI reaches both plot edges');
      assert.deepEqual(row.arrows.map(p => p[0][0]), row.edges, `${method}: arrows on this pooled row at both edges`);
      assert.ok(row.arrows[0][1][0] > row.edges[0] && row.arrows[1][1][0] < row.edges[1], 'arrows point outward');
    });
  }
}

for (const label of ["WORLDWIDE WOMEN'S CARDIOVASCULAR OUTCOMES NETWORK", '全世界女性心血管研究協力'.repeat(3), 'W'.repeat(65)]) {
  for (const output of ['live', 'export']) {
    test(`study label fits ${output} SVG: ${label}`, async t => {
      const page = await open(t, label);
      const selector = output === 'live' ? '#forest' : await exportedForest(page);
      const geometry = await page.locator(selector).evaluate(svg => {
        const text = [...svg.querySelectorAll('text')].find(n => Number(n.getAttribute('y')) === 29);
        const box = text.getBBox();
        return { x: box.x, right: box.x + box.width, axis: Number(svg.querySelector('.forest-axis').getAttribute('x1')), title: text.querySelector('title')?.textContent };
      });
      assert.ok(geometry.x >= 0, `label begins at x=${geometry.x}`);
      assert.ok(geometry.right <= geometry.axis - 9, 'label stays outside plotting area');
      if (label.length > 48) assert.equal(geometry.title, label, 'elided label retains full title');
    });
  }
}
