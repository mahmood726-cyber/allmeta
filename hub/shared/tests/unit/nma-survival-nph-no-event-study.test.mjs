// A study with no events in any of its arms in an interval must not move that interval's hazard ratio (R: meta::metainc gives it no weight).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const g = globalThis; g.window = g;
for (const f of ['shared/nma-multiarm-v1.js', 'shared/nma-survival-nph.js']) new Function(readFileSync(path.join(root, f), 'utf8')).call(g);
const N = Object.values(g).find(v => v && typeof v.buildContrasts === 'function' && typeof v.fit === 'function');
const rows = pt => [
  { study: 'S1', treatment: 'A', interval: '1', events: 5, ptime: 1000 }, { study: 'S1', treatment: 'B', interval: '1', events: 10, ptime: 1000 },
  { study: 'S2', treatment: 'A', interval: '1', events: 0, ptime: pt }, { study: 'S2', treatment: 'B', interval: '1', events: 0, ptime: 1000 }];
test('a no-event study leaves the interval hazard ratio where the informative study puts it (meta::metainc: IRR 2, seTE 0.5477226)', () => {
  for (const pt of [1000, 2000, 1e8]) {
    const r = N.fit(rows(pt), { model: 'fe', ref: 'A' }), e = r.intervals['1'].effects.B;
    assert.ok(Math.abs(e.logHR - Math.log(2)) < 1e-9, 'person-time ' + pt + ': HR ' + Math.exp(e.logHR));
    assert.ok(Math.abs(e.se - 0.5477225575) < 1e-9);
    assert.ok((r.omissions || r.warnings || []).concat(r.warnings || []).some(m => /S2/.test(m) && /no events/.test(m)), 'the omission is reported');
  }
});
test('a three-arm study with events in one arm only keeps all its comparisons', () => {
  const r3 = [{ study: 'S', treatment: 'A', interval: '1', events: 4, ptime: 500 }, { study: 'S', treatment: 'B', interval: '1', events: 0, ptime: 500 }, { study: 'S', treatment: 'C', interval: '1', events: 0, ptime: 500 }];
  assert.equal(N.buildContrasts(r3, 0.5, 'only0')['1'].length, 3);
});
