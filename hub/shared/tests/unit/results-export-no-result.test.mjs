import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Pages return null from getResults() until a model has been fitted (or after a
// refused fit). Every export button must still produce a file that says so.
const source = readFileSync(new URL('../../results-export.js', import.meta.url), 'utf8');

async function exportAll(result) {
  const clicks = new Map(), files = [];
  const target = { querySelector: s => ({ addEventListener: (_, fn) => clicks.set(s.match(/"(.+)"/)[1], fn) }) };
  const window = {};
  vm.runInNewContext(source, {
    window, console, setTimeout() {},
    Blob: class { constructor(parts) { this.text = parts.join(''); } },
    URL: { createObjectURL: b => { files.push(b.text); return ''; }, revokeObjectURL() {} },
    document: {
      title: 'Page', head: { appendChild() {} }, body: { appendChild() {}, removeChild() {} },
      createElement: () => ({ click() {} }), querySelector: () => null,
    },
  });
  window.alm.resultsExport({ target, getResults: () => result });
  const out = {};
  for (const [name, fn] of clicks) { files.length = 0; await fn(); out[name] = files.at(-1); }
  return out;
}

for (const empty of [null, undefined]) {
  test(`every export works when the page has no result (${empty})`, async () => {
    const out = await exportAll(empty);
    assert.deepEqual(Object.keys(out).sort(), ['csv', 'json', 'md', 'report-md', 'report-txt']);
    for (const name of ['csv', 'md', 'report-md', 'report-txt']) assert.match(out[name], /No results? yet/, name);
    assert.ok(!/undefined/.test(JSON.stringify(out)), 'no placeholder text');
  });
}

test('JSON stays null when there is no result, never a fabricated object', async () => {
  assert.equal((await exportAll(null)).json, 'null');
});

test('a real result still exports every value', async () => {
  const out = await exportAll({ mu: 0, k: 3, producedBy: { version: 'v9' } });
  for (const name of ['csv', 'md', 'report-md', 'report-txt']) {
    assert.match(out[name], /mu\W+0/, name);
    assert.ok(!/No results? yet/.test(out[name]), name);
  }
  assert.match(out['report-md'], /Release: v9/);
});
