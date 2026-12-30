// Run from the repository root: node --test extract/tests/reload-warnings.test.mjs
// Codex r8: event-count warnings (a pair that looks like a date, kept as an NMA arm) must survive a reload.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const slice = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i > 0 && j > i, a); return html.slice(i, j); };
const src = slice('    function num(s)', '    // ---- risk-of-bias') +
  slice('    function envelope()', '    function exportJSON()') +
  slice('    function save()', '    // ===================== example');

function page(store) {
  const ctx = vm.createContext({
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    EXTRACT_KEY: 'extract-v1', records: [], extractions: {},
    normRec: r => ({ id: r.id, title: r.title || '', year: r.year || '', doi: r.doi || '', pmid: r.pmid || '', abstract: r.abstract || '' }),
    pickPrimary: () => null
  });
  vm.runInContext(src + '\nthis.api = { save, load, extractEvents, get: id => extractions[id], set: (r, ex) => { records = [r]; extractions = {}; extractions[r.id] = ex; } };', ctx);
  return ctx.api;
}

test('event warnings survive a save and reload while the suspect pairs are kept', () => {
  const store = {};
  const a = page(store), warn = [];
  const text = 'Recruited from 1/2015 to 6/2018. Deaths 7/120 vs 9/118. RR 0.76 (95% CI 0.30 to 1.90).';
  const events = a.extractEvents(text, warn);
  assert.deepEqual(JSON.parse(JSON.stringify(events.slice(0, 2))), [{ events: 1, total: 2015 }, { events: 6, total: 2018 }]);
  assert.ok(warn.length >= 2);
  a.set({ id: 'r1', title: 't', abstract: text }, { id: 'r1', events, eventWarnings: warn, pico: {}, sampleSizes: {}, rob: {} });
  a.save();
  const b = page(store);
  assert.equal(b.load(), true);
  assert.deepEqual(JSON.parse(JSON.stringify(b.get('r1').eventWarnings)), JSON.parse(JSON.stringify(warn)));
});

test('a save made before warnings were stored still warns about date-like pairs on reload', () => {
  const store = { 'extract-v1': JSON.stringify({ _schema: 'extract-v1', records: [{ id: 'r1', title: 't', events: [{ events: 1, total: 2015 }, { events: 6, total: 2018 }, { events: 7, total: 120 }] }] }) };
  const b = page(store);
  assert.equal(b.load(), true);
  const w = b.get('r1').eventWarnings;
  assert.equal(w.length, 2, JSON.stringify(w));
  assert.match(w[0], /^1\/2015 looks like a date/);
  assert.match(w[1], /^6\/2018 looks like a date/);
});
