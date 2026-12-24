// Share link (hub/shared/url-state.js): when the state is too long for a link, the address must not keep the
// link of an EARLIER analysis. Before the fix write() returned false and left the old link in place; pages that
// ignore the return value (seen in Chromium on pet-peese, multilevel-ma and proportion-ma) then showed data set B
// under a link that opens data set A. heterogeneity, cumulative-subgroup and dta-sroc clear the link themselves.
// Found while testing allmeta against the audit of the R package meta (the class of register rows 70-71: a study
// set that silently differs from the one the user gave).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function load() {
  const window = { location: { hash: '' } };
  const warned = [];
  const ctx = vm.createContext({ window, btoa, atob, escape, unescape, encodeURIComponent, decodeURIComponent,
    console: { warn: (m) => warned.push(String(m)) } });
  vm.runInContext(readFileSync(new URL('../../url-state.js', import.meta.url), 'utf8'), ctx);
  window.alm.urlState({ version: 1 });
  return { window, url: window.alm.urlState, warned };
}

test('a state that fits is written and read back', () => {
  const { window, url } = load();
  assert.equal(url.write({ src: '0.1, 0.2' }), true);
  assert.ok(window.location.hash.length > 0);
  assert.deepEqual(JSON.parse(JSON.stringify(url.read())), { src: '0.1, 0.2' });
});

test('a state too long for a link: write() says false, warns, and the earlier link is gone', () => {
  const { window, url, warned } = load();
  url.write({ src: 'data set A' });
  assert.equal(url.write({ src: 'x'.repeat(6000) }), false);
  assert.ok(warned.some((w) => /too long/.test(w)));
  assert.equal(window.location.hash.replace(/^#/, ''), '', 'the link of data set A is still in the address');
  assert.equal(url.read(), null);
});

test('a page that falls back to a smaller state after an overflow still gets that state written (copas, gosh)', () => {
  const { url } = load();
  url.write({ src: 'data set A' });
  if (!url.write({ model: 'RE', src: 'x'.repeat(6000) })) url.write({ model: 'RE' });
  assert.deepEqual(JSON.parse(JSON.stringify(url.read())), { model: 'RE' });
});

test('while writes are suspended (a restore is running) the address is left alone, also for a long state', async () => {
  const { window, url } = load();
  url.write({ src: 'data set A' });
  const before = window.location.hash;
  await url.withoutWrites(async () => { assert.equal(url.write({ src: 'x'.repeat(6000) }), false); });
  assert.equal(window.location.hash, before);
});
