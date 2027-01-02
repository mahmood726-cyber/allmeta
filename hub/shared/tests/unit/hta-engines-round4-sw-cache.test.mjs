// HTA's service worker serves .js cache-first, so corrected engines (des.js, psa.js, partitioned_survival.js) need a
// new cache name: without one a returning visitor keeps running the cached files. The name below is the one that
// was live when those three corrections were made.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

test('HTA service worker: activating drops the cache that holds the engines from before the round-four repairs', async () => {
  const handlers = {}, deleted = [];
  const caches = { keys: async () => ['hta-pro-v1.0.9-pooled-model', 'another-app'], delete: async k => { deleted.push(k); return true; } };
  const self = { addEventListener: (n, f) => { handlers[n] = f; }, clients: { claim: async () => {} } };
  vm.runInNewContext(readFileSync(new URL('../../../../HTA/service-worker.js', import.meta.url), 'utf8'), { self, caches, console: { log() {} }, URL });
  let done;
  handlers.activate({ waitUntil: p => { done = p; } });
  await done;
  assert.deepEqual(deleted, ['hta-pro-v1.0.9-pooled-model']);
});
