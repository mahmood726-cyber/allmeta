import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const source = readFileSync(new URL('hub/shared/results-export.js', root), 'utf8');
const ZERO = '0'.repeat(40), REAL = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';

// Execute the real exporter; only the DOM button and download boundary are simulated.
async function report(results, { plain = false } = {}) {
  const handlers = new Map(), downloads = [];
  const target = {
    set innerHTML(_) {},
    querySelector: selector => ({ addEventListener: (_t, fn) => handlers.set(selector.match(/data-action="([^"]+)"/)[1], fn) }),
  };
  const blobs = new Map();
  const context = vm.createContext({
    Blob, console, setTimeout: fn => fn(),
    document: {
      head: { appendChild() {} }, body: { appendChild() {}, removeChild() {} },
      getElementById: () => null, querySelector: () => null, title: '',
      createElement: () => ({ click() { downloads.push(blobs.get(this.href)); } }),
    },
    URL: { createObjectURL(b) { const u = 'blob:' + blobs.size; blobs.set(u, b); return u; }, revokeObjectURL() {} },
  });
  context.window = context;
  vm.runInContext(source, context, { filename: 'hub/shared/results-export.js' });
  context.alm.resultsExport({ target, basename: 'x', getResults: () => results });
  handlers.get(plain ? 'report-txt' : 'report-md')();
  return downloads[0].text();
}

for (const plain of [false, true]) {
  const kind = plain ? 'txt' : 'md';
  test(`p17: all-zero producedBy.sha is not printed as Source commit (${kind})`, async () => {
    const text = await report({ pooled: 0.3, producedBy: { version: '1.2.3', sha: ZERO } }, { plain });
    assert.doesNotMatch(text, /Source commit/);
    assert.match(text, /Release: 1\.2\.3/);
  });
  test(`p17: all-zero sha with no version prints no provenance line (${kind})`, async () => {
    const text = await report({ pooled: 0.3, producedBy: { sha: ZERO } }, { plain });
    assert.doesNotMatch(text, /Source commit|Release:/);
  });
  test(`p17: real producedBy.sha is printed as Source commit (${kind})`, async () => {
    const text = await report({ pooled: 0.3, producedBy: { version: '1.2.3', sha: REAL } }, { plain });
    assert.match(text, new RegExp('Source commit: ' + REAL));
  });
}
