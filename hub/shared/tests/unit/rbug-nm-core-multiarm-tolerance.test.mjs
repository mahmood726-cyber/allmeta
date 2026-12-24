// [R-package bug bench, lane nm-core] The check that a multi-arm study's contrasts agree (A-C = A-B + B-C) uses an
// absolute tolerance of 0.001 in outcome units (shared/nma-multiarm-v1.js; the same number is in
// component-nma/cnma-multiarm.js and nma-inconsistency). So whether a study is refused depends on the unit the
// outcome is written in. Marked todo: the replacement rule is a decision (see the pull request).
import test from 'node:test';
import assert from 'node:assert/strict';
import NM from '../../../../shared/nma-multiarm-v1.js';

const net = (dev, s) => [
  { study: 's1', t1: 'A', t2: 'B', est: 1.0, se: 0.3 }, { study: 's1', t1: 'A', t2: 'C', est: 2.0, se: 0.3 }, { study: 's1', t1: 'B', t2: 'C', est: 1.0 - dev, se: 0.3 },
  { study: 's2', t1: 'A', t2: 'B', est: 0.9, se: 0.2 }, { study: 's3', t1: 'B', t2: 'C', est: 1.1, se: 0.2 }, { study: 's4', t1: 'A', t2: 'C', est: 2.1, se: 0.25 },
].map(r => ({ ...r, est: r.est * s, se: r.se * s }));
const SCALES = [1e-6, 1e-3, 1, 1e3, 1e6];

test('a three-arm study whose contrasts disagree by half its effect is refused in every unit', { todo: 'decision needed: the tolerance is 0.001 in outcome units' }, () => {
  const accepted = SCALES.filter(s => NM.analyse(net(0.5, s), {}).ok);
  assert.deepEqual(accepted, [], `fitted without a message in units x${accepted.join(', x')}`);
});

test('a three-arm study whose contrasts agree to 4 significant figures is accepted in every unit', { todo: 'decision needed: the tolerance is 0.001 in outcome units' }, () => {
  const refused = SCALES.filter(s => !NM.analyse(net(0.0005, s), {}).ok);
  assert.deepEqual(refused, [], `refused in units x${refused.join(', x')}`);
});
