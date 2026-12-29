// Lane absolute2, effectsize register class K10 (confidence level 0, 1, a per cent typed as a proportion or the
// reverse, blank, text): free-text level fields.
// Pins that an impossible or mis-scaled level is refused with the reason and never produces an interval.
// Checked in Chromium on main 61e568a with 0, 1, 95, 0.3, 0.95, blank and "abc" on each field. Also probed there,
// and refusing the same way, but not pinned here because their checks live in page scripts that need a browser:
// pubbias-tests (fixw-level, fsn-alpha, tes-alpha, tes-tesalpha), cumulative-subgroup (csx-level-ci), copas (conv-level).
// The meta-regression panel of multivariate-ma is not pinned: it accepted 0.95 as 0.95% (fixed in its own pull request).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { page } from './rbug-es-absolute2-helpers.mjs';

const require = createRequire(import.meta.url);
const BAD_PCT = [0, 0.3, 0.95, '0.95', '', 'abc', 100, -5, NaN];

test('multivariate-ma inference and estimators panels: the level is a percentage from 1 to 99.9', () => {
  for (const mod of ['inference', 'estimators']) {
    const M = require('../../../../multivariate-ma/' + mod + '.js');
    for (const L of BAD_PCT) {
      const r = M.compute([], {}, L);
      assert.equal(r.status, 'refused', mod + ' ' + JSON.stringify(L));
      assert.match(r.reason, /^Confidence level must be a number from 1 to 99\.9 \(percent\)/, mod + ' ' + JSON.stringify(L));
    }
    // a legal level passes the level check (and is then refused for the empty data, not for the level)
    assert.doesNotMatch(M.compute([], {}, 95).reason, /^Confidence level/);
  }
});

test('influence radial and Baujat panel: the level is a percentage from 50 to below 100', () => {
  const R = require('../../../../influence/radial-re.js');
  const rows = [{ te: 0.1, se: 0.1 }, { te: 0.3, se: 0.2 }, { te: 0.5, se: 0.15 }, { te: 0.2, se: 0.1 }];
  for (const L of [0, 1, 0.3, 0.95, 49.9, '', 'abc', 100]) {
    assert.throws(() => R.radial(rows, { model: 'REML', level: L }), /The level must be a percentage from 50 to below 100/, JSON.stringify(L));
  }
});

test('component-nma: a level of 0, 1 or 95 is refused (the field is a proportion strictly between 0 and 1)', () => {
  const src = 'drug+exercise | control | -0.45 | 0.12\ndrug | control | -0.30 | 0.10\nexercise | control | -0.20 | 0.11\n'
    + 'drug+education | control | -0.40 | 0.14\ndrug+exercise+education | control | -0.55 | 0.15\nexercise+education | control | -0.30 | 0.13\ndrug | exercise | -0.12 | 0.10';
  for (const level of ['0', '1', '95', '-0.5']) {
    const t = page('component-nma', { src, level }); t.run();
    assert.equal(t.out('fit-status'), 'Not calculated: Confidence level must be a number strictly between 0 and 1.', level);
  }
});
