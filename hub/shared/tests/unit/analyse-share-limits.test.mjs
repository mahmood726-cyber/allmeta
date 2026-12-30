import test from 'node:test';
import assert from 'node:assert/strict';
import P from '../../../../shared/url-pack.js';

test('pack enforces the encoded boundary and round trips Unicode', async () => {
  const o = { text: 'Étude 日本語', measure: 'RR' };
  const s = await P.pack(o);
  assert.deepEqual(await P.unpack(s), o);
  assert.equal(await P.pack(o, { maxLen: s.length }), s);
  await assert.rejects(P.pack(o, { maxLen: s.length - 1 }), { code: 'TOO_LARGE' });
});

test('unpack bounds encoded input and decompressed bytes before JSON parsing', async () => {
  const o = { text: 'A'.repeat(20000) }, s = await P.pack(o);
  const size = new TextEncoder().encode(JSON.stringify(o)).length;
  assert.deepEqual(await P.unpack(s, { maxLen: s.length, maxBytes: size }), o);
  await assert.rejects(P.unpack(s, { maxLen: s.length - 1 }), { code: 'TOO_LARGE' });
  await assert.rejects(P.unpack(s, { maxBytes: size - 1 }), { code: 'TOO_LARGE' });
});
