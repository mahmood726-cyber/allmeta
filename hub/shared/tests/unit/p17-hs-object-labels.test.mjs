import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { page } from './p17-review-harness.mjs';
const require = createRequire(import.meta.url);
const H = require('../../../../correlation-ma/hs-core.js');

// Codex review of #996 (round 2): labels such as toString matched inherited Object properties,
// so the Hunter-Schmidt panel called a unique label "repeated" and dropped the correction.
const rows = (first) => [[first, 0.2, 50], ['B', 0.3, 60], ['C', 0.4, 70], ['D', 0.1, 80]];

for (const name of ['toString', 'constructor', '__proto__', 'hasOwnProperty']) {
  test(`reliability box keeps ${name} as an own entry`, () => {
    const parsed = H.parseReliabilities(`${name}, 0.8, 0.9\nB, 0.8, 0.9`);
    assert.equal(Object.prototype.hasOwnProperty.call(parsed.map, name), true);
    assert.deepEqual({ ...parsed.map[name] }, { rxx: 0.8, ryy: 0.9 });
    assert.equal(parsed.rejected.length, 0);
    assert.equal(H.parseReliabilities('B, 0.8, 0.9').map[name], undefined);
  });
  test(`Hunter-Schmidt panel corrects a study labelled ${name} like any other label`, () => {
    const run = (first) => {
      const p = page(['correlation-ma/hs-core.js', 'correlation-ma/hs-ui.js']);
      p.input('f-data', rows(first).map(r => r.join(',')).join('\n'));
      p.input('alm-hs-rel', rows(first).map(r => `${r[0]}, 0.8, 0.9`).join('\n'));
      return p;
    };
    const ref = run('A').window._almCorrHS();
    const p = run(name), got = p.window._almCorrHS();
    assert.ok(ref && ref.result.corrected, 'control label A gets the corrected analysis');
    assert.doesNotMatch(p.node('alm-hs-notice').innerHTML, /repeated/);
    assert.ok(got && got.result.corrected, p.node('alm-hs-notice').innerHTML);
    assert.equal(got.result.corrected.mean_rho, ref.result.corrected.mean_rho);
  });
}
