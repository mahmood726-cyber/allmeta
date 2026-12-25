import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

test('webr-runner repro script escapes a backslash in a study label (valid R string)', () => {
  const W = require('../../../../shared/webr-runner.js');
  const script = W.buildReproScript([{ label: 'Smith\\', est: -0.3, se: 0.1 }, { label: 'C:\\data\\B', est: 1, se: 1 }, { label: 'Q "x"', est: 1, se: 1 }], 'REML', 'z');
  const line = script.split('\n').find((l) => l.startsWith('  study'));
  assert.equal(line, '  study = c("Smith\\\\", "C:\\\\data\\\\B", "Q \\"x\\""),');
});
