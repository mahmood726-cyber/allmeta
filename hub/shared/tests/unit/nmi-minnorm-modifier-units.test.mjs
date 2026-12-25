// nmi: the "Min-norm (reference)" covariance is not invariant to how the effect modifier is coded.
// The same four studies, the same subgroups, the same target (the midpoint):
//   levels 0 and 1     -> A>B SE 0.309     levels 40 and 60 (e.g. mean age) -> A>B SE 2.92
//   levels 0 and 100   -> 0.320            levels 4000 and 6000             -> 29.2
// The point estimates agree; only the standard errors (and so the intervals) move. The page accepts any number as
// a modifier level and said nothing. The reference (NMI_Functions.R) defines the min-norm solution on the raw values
// and codes modifiers as proportions in [0, 1], so this is the reference's behaviour too; the page must say it.
// Class: results that change with the unit of a covariate (the unit-rescaling probes of the 24 Dec 2026 comparison
// with the NMA-package audit registers; cf. gemtc G02 for outcome units. Those R claims are not re-tested here).
// After the fix: fit() with cov "minnorm" always warns that the SEs depend on the coding, and names the studies
// whose modifier values are outside 0 to 1. The independent covariance is unit-free and carries no such warning.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
require('../../../../shared/ma-core.js');
require('../../../../shared/nma-multiarm-v1.js');
const NMI = require('../../../../shared/nmi.js');

const D = [['TRIAL-1', 'A', 'B', 0.30, 0.44, 1.30, 0.22], ['TRIAL-2', 'A', 'B', 0.42, 0.46, 1.24, 0.24],
  ['TRIAL-3', 'A', 'C', 0.55, 0.22, 2.05, 0.44], ['TRIAL-4', 'A', 'C', 0.48, 0.24, 2.12, 0.46]];   // the page's example
const studies = (lo, hi) => D.map(([study, t1, t2, ea, sa, eb, sb]) => ({ study, t1, t2, X: [[lo], [hi]], TE: [ea, eb], se: [sa, sb] }));
const run = (lo, hi, cov) => NMI.fit(studies(lo, hi), [(lo + hi) / 2], { ref: 'A', model: 'fe', cov, points: 'subgroups' });
const ab = f => f.contrasts.find(c => c.from === 'A' && c.to === 'B');
const CODINGS = [[0, 1], [0, 100], [40, 60], [0.4, 0.6], [4000, 6000], [-1, 1]];
const UNIT = /depend on the unit and origin in which the effect modifier is coded/;

test('the dependence is real: min-norm SE changes with the coding, the estimate does not', () => {
  const base = ab(run(0, 1, 'minnorm')), age = ab(run(40, 60, 'minnorm'));
  assert.ok(Math.abs(base.est - age.est) < 1e-3, `${base.est} vs ${age.est}`);
  assert.ok(age.se > 5 * base.se, `SE ${base.se} (0/1) vs ${age.se} (40/60)`);
});

test('min-norm: every fit warns that the SEs depend on the coding', () => {
  for (const [lo, hi] of CODINGS) {
    const f = run(lo, hi, 'minnorm');
    assert.equal(f.ok, true, f.error);
    assert.ok(f.warnings.some(w => UNIT.test(w)), `levels ${lo}/${hi}: no warning (${JSON.stringify(f.warnings)})`);
  }
});

test('min-norm: studies with modifier values outside 0 to 1 are named; inside, none is', () => {
  const inside = run(0, 1, 'minnorm').warnings.find(w => UNIT.test(w));
  assert.doesNotMatch(inside, /outside 0 to 1/);
  assert.doesNotMatch(run(0.4, 0.6, 'minnorm').warnings.find(w => UNIT.test(w)), /outside 0 to 1/);
  for (const [lo, hi] of [[40, 60], [0, 100], [-1, 1], [4000, 6000]]) {
    const w = run(lo, hi, 'minnorm').warnings.find(x => UNIT.test(x));
    assert.match(w, /Modifier values outside 0 to 1 are used here \(study TRIAL-1, TRIAL-2, TRIAL-3, TRIAL-4\)/, `levels ${lo}/${hi}`);
  }
  // only the study that is outside is named
  const s = studies(0, 1); s[2].X = [[40], [60]];
  const w = NMI.fit(s, [0.5], { ref: 'A', cov: 'minnorm', points: 'subgroups' }).warnings.find(x => UNIT.test(x));
  assert.match(w, /\(study TRIAL-3\)/);
});

test('independent covariance: no such warning, and estimates and SEs are the same in every coding (pin)', () => {
  const base = run(0, 1, 'independent');
  assert.ok(!base.warnings.some(w => UNIT.test(w)));
  for (const [lo, hi] of CODINGS) {
    const f = run(lo, hi, 'independent');
    assert.ok(!f.warnings.some(w => UNIT.test(w)));
    f.contrasts.forEach((c, i) => {
      assert.ok(Math.abs(c.est - base.contrasts[i].est) < 1e-12, `levels ${lo}/${hi} ${c.from}>${c.to} est`);
      assert.ok(Math.abs(c.se - base.contrasts[i].se) < 1e-12, `levels ${lo}/${hi} ${c.from}>${c.to} SE`);
    });
  }
});

test('default covariance (none given) is the independent one: no warning', () => {
  const f = NMI.fit(studies(40, 60), [50], { ref: 'A', points: 'subgroups' });
  assert.ok(!f.warnings.some(w => UNIT.test(w)));
});
