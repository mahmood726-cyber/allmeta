import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

function store(initial, quotaAfter) {
  const m = new Map(Object.entries(initial || {}));
  return {
    get length() { return m.size; },
    key: (i) => Array.from(m.keys())[i],
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem(k, v) { if (quotaAfter !== undefined && !m.has(k) && m.size >= quotaAfter) throw new Error('QuotaExceededError'); m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    clear: () => m.clear(),
    _m: m,
  };
}
function load(ls) {
  globalThis.localStorage = ls;
  const p = require('../../../../shared/project-save.js');
  return p;
}
const proj = (entries) => ({ _schema: 'allmeta-project-v1', entries });

test('full-replace restore keeps local secrets', () => {
  const ls = store({ 'truthcert-hmac-key': 'SECRET', 'my-ai-key': 'K', 'old-app-state': 'x' });
  const P = load(ls);
  P.restore(proj({ 'ma-studies': '[1]' }), { clear: true });
  assert.equal(ls.getItem('truthcert-hmac-key'), 'SECRET');
  assert.equal(ls.getItem('my-ai-key'), 'K');
  assert.equal(ls.getItem('old-app-state'), null);
  assert.equal(ls.getItem('ma-studies'), '[1]');
});

test('a storage failure part-way is reported, not swallowed', () => {
  const ls = store({}, 2);
  const P = load(ls);
  assert.throws(() => P.restore(proj({ a: '1', b: '2', c: '3', d: '4' })), /2 of 4/);
});

test('non-string entry values are not stored as "[object Object]"', () => {
  const ls = store({});
  const P = load(ls);
  P.restore(proj({ a: { x: 1 }, b: 5 }));
  assert.equal(ls.getItem('a'), '{"x":1}');
  assert.equal(ls.getItem('b'), '5');
});
