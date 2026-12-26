// HTA frontierMeta.js AdvancedPublicationBias: the E-value and the unadjusted estimate against R.
// Reference: hta-frontier-pubbias-r-validation.R. The fixture also records what metasens::copas and
// metafor::selmodel give on the same two data sets; the page's "Copas", "Andrews-Kasy" and "RoBMA"
// numbers do not match those and are listed for a decision, so they are not asserted here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const F = require(path.join(here, '../../../../HTA/src/engine/frontierMeta.js'));
const fx = JSON.parse(readFileSync(path.join(here, 'hta-frontier-pubbias-r-validation.json'), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
const pb = new F.AdvancedPublicationBias();

test('E-value follows the VanderWeele-Ding rule on 60 cases (ratios below 1, intervals including the null, shifted null)', () => {
  let worst = 0;
  for (const c of fx.evalue) {
    const e = pb._calculateEValue(c.effect, c.se, c.threshold);
    assert.ok(Number.isFinite(e.point) && Number.isFinite(e.ci), `not finite for ${JSON.stringify(c)}`);
    worst = Math.max(worst, rel(e.point, c.point), rel(e.ci, c.ci));
  }
  assert.ok(worst < 1e-7, `largest relative difference ${worst}`);
});

test('Mathur-VanderWeele panel: unadjusted estimate is metafor DL, E-value is finite for a protective effect (BCG)', () => {
  for (const name of ['bcg', 'selected']) {
    const c = fx[name];
    const r = pb.mathurVanderWeele(c.y.map((y, i) => ({ effect: y, se: c.se[i] })));
    assert.ok(Math.abs(r.standardEstimate.effect - c.dl[0]) / c.dl[1] < 1e-8);
    assert.ok(rel(r.standardEstimate.se, c.dl[1]) < 1e-8);
    assert.ok(Number.isFinite(r.eValue.point) && r.eValue.point >= 1, `${name}: E-value ${r.eValue.point}`);
  }
  // BCG pooled log RR -0.7141 (RR 0.4896): E-value 3.50, interval limit 2.23
  const bcg = pb.mathurVanderWeele(fx.bcg.y.map((y, i) => ({ effect: y, se: fx.bcg.se[i] })));
  assert.ok(Math.abs(bcg.eValue.point - 3.5015) < 1e-3 && Math.abs(bcg.eValue.ci - 2.2333) < 1e-3);
});
