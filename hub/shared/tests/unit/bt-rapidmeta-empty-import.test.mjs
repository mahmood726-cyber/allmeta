// Synthesis journal "Import RapidMeta": a file with no usable trial must leave the shared studies and pooled
// result as they were. It wrote an empty list first, then said "No usable trials found".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ROOT = new URL('../../../../', import.meta.url);
function ctx() {
  const store = new Map();
  const c = { console, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) } };
  c.globalThis = c;
  vm.createContext(c);
  for (const f of ['shared/ma-core.js', 'shared/ma-studies-v1.js', 'shared/ma-pooled-v1.js', 'shared/rapidmeta-import.js']) {
    vm.runInContext(readFileSync(new URL(f, ROOT), 'utf8'), c, { filename: f });
  }
  return { c, store };
}

for (const [name, config] of [['another tool\'s JSON', { result: 1 }], ['trials with no effect', { trials: [{ name: 'A' }, { name: 'B', publishedHR: 0.8 }] }]]) {
  test(name + ' changes nothing on the shared stores', () => {
    const { c, store } = ctx();
    c.MaStudies.write([{ label: 'Mine 1', est: -0.2, se: 0.1 }, { label: 'Mine 2', est: -0.3, se: 0.2 }]);
    c.MaPooled.write({ pointEstimate: 0.8, ciLo: 0.7, ciHi: 0.9, scale: 'ratio', measure: 'RR', k: 2 });
    const before = [...store.entries()];
    const res = c.RapidMetaImport.loadToBus(config);
    assert.equal(res.studies.length, 0);
    assert.deepEqual([...store.entries()], before);
  });
}

test('a usable file still replaces the studies', () => {
  const { c } = ctx();
  c.MaStudies.write([{ label: 'Mine 1', est: -0.2, se: 0.1 }]);
  c.RapidMetaImport.loadToBus({ trials: [{ name: 'T', publishedHR: 0.8, hrLCI: 0.6, hrUCI: 1.0 }] });
  assert.equal(c.MaStudies.read().map(s => s.label).join(), 'T');
});
