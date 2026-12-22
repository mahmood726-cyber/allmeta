import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const S = require('../../../../crossed-ma/struct.js');

// Synthetic adversarial-review fixture, seed 13 (repro-spgau.csv), not study data.
// Independent matrix-form REML profiling in R 4.6.0, checked with metafor 5.2.1:
// maximize over log(range) on [-12, 12], refining each grid-local maximum with
// optimize(), then uniroot(2 * (maxLL - profileLL(tau2)) - qchisq(.95, 1)).
const rows = [
  ['g0', 4.820601333049126, 2.6132645801408216, -1.6763, 0.11215451620635576],
  ['g0', 1.0489837947534397, 0.9303329529939219, 0.9104, 0.03647088497062213],
  ['g0', 2.839561810833402, 2.8025484521640465, 0.5134, 0.17771487971884198],
  ['g0', 3.184837832232006, 3.3720669633476064, -1.2468, 0.12952943858806976],
  ['g1', 4.13823121052701, 0.4850734554929659, 0.4583, 0.15377401430276222],
  ['g1', 4.2179478268371895, 0.7858371565816924, -0.5821, 0.043009315385716035],
  ['g1', 2.2024512832285836, 1.4015870419098064, 0.2802, 0.07844103174400516],
  ['g1', 1.4581606566207483, 1.0463326348690316, 0.4067, 0.0919162946299184],
  ['g2', 0.1899998151930049, 0.6217551202280447, 0.4967, 0.17806662097689696],
  ['g2', 4.25542329729069, 4.6432937699137256, 1.7934, 0.040191092110471796],
  ['g2', 0.4325437528314069, 1.0695526812924072, 0.685, 0.14097351683420128],
  ['g2', 4.282985947211273, 3.363152827951126, 0.5123, 0.06662732889060863],
];
const input = {
  yi: rows.map(r => r[3]), vi: rows.map(r => r[4]),
  outer: rows.map(r => r[0]), inner: rows.map((_, i) => String(i)),
  coords: rows.map(r => r.slice(1, 3)), struct: 'SPGAU', method: 'REML', level: 0.95,
};
const fit = S.fit(input);
const cutoff = 3.841458820694124;

test('SPGAU variance profile searches beyond a converged short-range plateau', () => {
  const tau2 = 2.3202676560769744, range = 1.783103447412;
  const alternative = S.logLikAt(input, [tau2], [range]).logLik;
  assert.ok(Math.abs(alternative - (-16.282699620938)) < 1e-6, 'metafor fixed-parameter likelihood');
  const profiled = fit.profileLogLik(0, tau2);
  assert.ok(profiled >= alternative - 1e-6, `profile ${profiled} is below feasible likelihood ${alternative}`);
  assert.ok(2 * (fit.logLik - profiled) < cutoff, 'the old upper endpoint belongs inside the interval');
});

for (const distanceScale of [1, 1000]) {
  test(`SPGAU variance interval agrees with independent R profiling (distance scale ${distanceScale})`, () => {
    const f = distanceScale === 1 ? fit : S.fit({ ...input,
      coords: input.coords.map(c => c.map(x => x * distanceScale)) });
    const ci = f.profileInterval(0);
    assert.equal(f.converged, true);
    assert.equal(ci.unreliable, false);
    assert.ok(Math.abs(ci.upper - 3.613970212056) < 1e-6, `upper ${ci.upper}, R 3.613970212056`);
    assert.ok(Math.abs(ci.lower - 0.35141181507037184) < 1e-6, `lower ${ci.lower}`);
    for (const edge of [ci.lower, ci.upper]) {
      assert.ok(Math.abs(2 * (f.logLik - f.profileLogLik(0, edge)) - cutoff) < 1e-6,
        `profile deviance at ${edge} must reach the cutoff`);
    }
  });
}
