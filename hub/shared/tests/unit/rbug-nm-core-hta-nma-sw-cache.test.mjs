// HTA's service worker serves .js cache-first, so a corrected engine needs a new cache name: without one a
// returning visitor's first load after the fix still runs the cached nma.js. The name below is the one that was
// live when the multi-arm covariance (#1575) and this SMD change were made.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

test('HTA service worker: activating drops the cache that holds the earlier NMA engine', async () => {
  const handlers = {}, deleted = [];
  const caches = { keys: async () => ['hta-pro-v1.0.6-copas-second-start', 'another-app'], delete: async k => { deleted.push(k); return true; } };
  const self = { addEventListener: (n, f) => { handlers[n] = f; }, clients: { claim: async () => {} } };
  vm.runInNewContext(readFileSync(new URL('../../../../HTA/service-worker.js', import.meta.url), 'utf8'), { self, caches, console: { log() {} }, URL });
  let done;
  handlers.activate({ waitUntil: p => { done = p; } });
  await done;
  assert.deepEqual(deleted, ['hta-pro-v1.0.6-copas-second-start']);
});
