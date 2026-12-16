// Mutation-test the actual chart E2E callback, not a duplicate of its assertions.
// Run with node --test <this file> (local Chromium required).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, sep, extname } from 'node:path';
import vm from 'node:vm';
import { chromium, expect } from '@playwright/test';

const spec = new URL('../nma-inconsistency-e2e.spec.mjs', import.meta.url);
const root = resolve(fileURLToPath(new URL('../../../../', import.meta.url)));
const origin = 'http://127.0.0.1:8000';
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function runChart(mutation) {
  const context = await browser.newContext({ baseURL: origin, serviceWorkers: 'block' });
  // All requests are fulfilled from this checkout. Never contact external hosts.
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    const path = resolve(root, '.' + decodeURIComponent(url.pathname));
    if (url.origin !== origin || !path.startsWith(root + sep)) return route.abort();
    try { await route.fulfill({ body: readFileSync(path), contentType: mime[extname(path)] || 'application/octet-stream' }); }
    catch { await route.fulfill({ status: 404, body: '' }); }
  });
  const page = await context.newPage();
  const cases = [];
  const register = (name, fn) => cases.push({ name, fn });
  register.describe = { configure() {} };
  const seen = { png: 0, jpg: 0, pdf: 0 };
  const reader = (...args) => {
    const buf = readFileSync(...args);
    if (!Buffer.isBuffer(buf)) return buf;
    const fmt = buf.subarray(1, 4).toString() === 'PNG' ? 'png'
      : buf[0] === 255 && buf[1] === 216 ? 'jpg'
      : buf.subarray(0, 5).toString() === '%PDF-' ? 'pdf' : null;
    if (fmt && ++seen[fmt] === mutation?.chart + 1 && fmt === mutation.format) {
      return buf.subarray(0, { png: 4, jpg: 2, pdf: 5 }[fmt]);
    }
    return buf;
  };
  const bindings = {};
  // Evaluate the spec's real callbacks with only its imports substituted. Keep the
  // source assertions intact; no experimental VM-module flag or copied checks.
  const source = readFileSync(spec, 'utf8');
  const imports = /^import \{ ([^}]+) \} from '([^']+)';$/gm;
  try {
    for (const [, names, name] of source.matchAll(imports)) {
      const exports = name === '@playwright/test' ? { test: register, expect }
        : name === 'node:fs' ? { readFileSync: reader }
        : await import(name.startsWith('.') ? new URL(name, spec).href : name);
      for (const key of names.split(',').map(s => s.trim())) bindings[key] = exports[key];
    }
    vm.runInNewContext(source.replace(imports, ''), bindings, { filename: fileURLToPath(spec) });
    const chart = cases.find(c => c.name.startsWith('chart downloads:'));
    assert.ok(chart, 'chart download E2E case must exist');
    await chart.fn({ page });
  } finally { await context.close(); }
}

test('the chart E2E accepts genuine downloads', { timeout: 120_000 }, () => runChart());
for (const [chart, name] of ['forest', 'network', 'delta-Q'].entries()) {
  for (const format of ['png', 'jpg', 'pdf']) {
    test(`the chart E2E rejects a prefix-only ${name} ${format}`, { timeout: 120_000 }, async () => {
      await assert.rejects(runChart({ chart, format }), /chart download/i,
        `the E2E accepted an unusable ${name} ${format} download`);
    });
  }
}
