// B6 use-case run: the page's exported RoBMA script stopped unless RoBMA was exactly 4.0.0 (5.0.0 installed), so it could not be
// run as written. RoBMA(yi, sei, measure) exists from 4.0.0 on; the gate is now a stop below 4.0.0 and a warning above it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
require('../../../../shared/robma.js'); require('../../../../robma/full-r.js');
test('version gate: stops below 4.0.0 only, warns on other versions', () => {
  const s = globalThis.RobmaFullR.build(['0.1', '0.3'], ['0.2', '0.25'], 'SMD');
  assert.ok(!/packageVersion\('RoBMA'\)\)\s*!=\s*'4\.0\.0'\) stop/.test(s), 'still stops on any version other than 4.0.0');
  assert.match(s, /rv < '4\.0\.0'\) stop\(/);
  assert.match(s, /rv != '4\.0\.0'\) warning\(/);
  assert.match(s, /library\(RoBMA\)/); assert.match(s, /RoBMA\(yi = y, sei = se, measure = "SMD"/);
});
