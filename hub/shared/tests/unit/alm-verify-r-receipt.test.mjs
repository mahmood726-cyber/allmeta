// node:test — the Verify-in-R ZIP's truthcert.json keeps every study row when a signing key is configured.
// The HMAC signer (MaStudies.toTruthCert) keeps only effect/SE records; proportion-ma rows are counts {x, n, label},
// so a signed receipt used to carry studies: [] (Codex review of #177). Count rows now get the keyless seal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const store = { 'truthcert-hmac-key': 'a-configured-signing-key' };
globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem() {}, removeItem() {} };
require('../../../../shared/ma-studies-v1.js');
const TC = require('../../../../shared/truthcert-export.js');
const V = require('../../../../shared/alm-verify-r.js');

// proportion-ma built-in example (seven studies).
const rows = [[12, 150], [8, 90], [20, 220], [5, 60], [15, 180], [3, 40], [25, 300]]
  .map(([x, n], i) => ({ x, n, label: 'Study ' + (i + 1) }));
const results = { app: 'proportion-ma', passed: true };
test.after(() => { delete globalThis.localStorage; });

test('count rows with a configured signing key: keyless receipt keeps all seven studies and verifies', async () => {
  const receipt = JSON.parse(await V.receiptJSON(rows, 'proportion-ma', results));
  assert.equal(receipt.studies.length, 7);
  assert.deepEqual(receipt.studies, rows);
  assert.equal(typeof receipt.contentHash, 'string');
  assert.equal(await TC.verifyContentHash(receipt), true);
});

test('effect/SE rows with a configured key are still HMAC-signed with every study', async () => {
  const es = [{ label: 'A', est: 0.1, se: 0.2 }, { label: 'B', est: -0.3, se: 0.25 }];
  const receipt = JSON.parse(await V.receiptJSON(es, 'heterogeneity', results));
  assert.equal(receipt.studies.length, 2);
  assert.ok(receipt.signature || receipt.mac || receipt.sig || receipt.hmac, 'signed receipt carries a signature field: ' + Object.keys(receipt));
});

test('no rows array: empty keyless receipt, no throw', async () => {
  const receipt = JSON.parse(await V.receiptJSON(undefined, 'x', results));
  assert.deepEqual(receipt.studies, []);
});
