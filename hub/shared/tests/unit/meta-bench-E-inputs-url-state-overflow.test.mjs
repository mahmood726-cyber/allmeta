// Share link (hub/shared/url-state.js): when the state is too long for a link, the address must not keep the
// link of an EARLIER analysis. The module drops it for a page that asks (opts.dropStaleOnOversize; opt-in because
// pages with their own Back/Forward handling rely on the old entry). Six pages that ignore the return value of
// write() did not ask, and showed data set B under a link that opens data set A (the class of R meta register rows
// 70-71: a study set that silently differs from the one the user gave). Browser check: ../meta-bench-E-inputs-stale-link.spec.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function load() {
  const entries = [new URL('https://example.test/page/?mode=test')];
  let index = 0;
  const push = value => {
    entries.splice(index + 1);
    entries.push(new URL(value, entries[index]));
    index++;
  };
  const window = { location: {
    get hash() { return entries[index].hash; },
    set hash(value) {
      const next = new URL(entries[index]);
      next.hash = value;
      if (next.href !== entries[index].href) push(next);
    },
    get pathname() { return entries[index].pathname; },
    get search() { return entries[index].search; }
  } };
  window.history = {
    pushState: (_state, _title, value) => push(value),
    replaceState: (_state, _title, value) => { entries[index] = new URL(value, entries[index]); },
    back: () => { if (index > 0) index--; },
    forward: () => { if (index + 1 < entries.length) index++; },
    get length() { return entries.length; }
  };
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

test('a state too long for a link, page asks to drop: write() says false, warns, and the earlier link is gone', () => {
  const { window, url, warned } = load();
  url.write({ src: 'data set A' });
  assert.equal(url.write({ src: 'x'.repeat(6000) }, { dropStaleOnOversize: true }), false);
  assert.ok(warned.some((w) => /too long/.test(w)));
  assert.equal(window.location.hash.replace(/^#/, ''), '', 'the link of data set A is still in the address');
  assert.equal(url.read(), null);
});

test('a page that falls back to a smaller state after an overflow still gets that state written (copas, gosh)', () => {
  const { url } = load();
  url.write({ src: 'data set A' });
  if (!url.write({ model: 'RE', src: 'x'.repeat(6000) }, { dropStaleOnOversize: true })) url.write({ model: 'RE' });
  assert.deepEqual(JSON.parse(JSON.stringify(url.read())), { model: 'RE' });
});

test('while writes are suspended (a restore is running) the address is left alone, also for a long state', async () => {
  const { window, url } = load();
  url.write({ src: 'data set A' });
  const before = window.location.hash;
  await url.withoutWrites(async () => { assert.equal(url.write({ src: 'x'.repeat(6000) }, { dropStaleOnOversize: true }), false); });
  assert.equal(window.location.hash, before);
});

test('without the option the earlier link is left (pages that handle it themselves)', () => {
  const { window, url } = load();
  url.write({ src: 'data set A' });
  const before = window.location.hash;
  assert.equal(url.write({ src: 'x'.repeat(6000) }), false);
  assert.equal(window.location.hash, before);
});

test('dropping an oversized state preserves the earlier shareable analysis through Back and Forward', () => {
  const { window, url } = load();
  url.write({ src: 'data set A' });
  const small = window.location.hash;
  const length = window.history.length;
  const oversized = { src: 'x'.repeat(9000) };
  assert.equal(url.write(oversized, { dropStaleOnOversize: true }), false);
  assert.equal(window.location.hash, '');
  assert.equal(window.location.pathname, '/page/');
  assert.equal(window.location.search, '?mode=test');
  assert.equal(window.history.length, length + 1);
  // Further oversized writes must not insert empty entries before the earlier analysis.
  url.write(oversized, { dropStaleOnOversize: true });
  assert.equal(window.history.length, length + 1);
  for (let i = 0; i < 2; i++) {
    window.history.back();
    assert.equal(window.location.hash, small);
    assert.equal(url.read().src, 'data set A');
    window.history.forward();
    assert.equal(window.location.hash, '');
    assert.equal(url.read(), null);
  }
});
