// [R-package bug bench, lane nm-core] nma displays panel, comparison-adjusted funnel tests (Egger, Begg, Thompson).
// A comparison with one study has a centred effect of exactly 0 (the study minus itself); the panel computes it as
// a difference of two floating-point numbers, so it is rounding noise of about 1e-17. When every comparison has one
// study the three tests are then computed on noise alone and a p-value is printed; with some single-study
// comparisons the rank test's ties are broken by the sign of that noise, so its statistic changes with the unit.
// Marked todo: fixing it changes one published Begg statistic that today equals netmeta's (see the pull request).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.AlmNmaMultiarm = require('../../../../shared/nma-multiarm-v1.js');
const D = require('../../../../nma/displays-panel.js');

const triangle = [{ study: 's1', t1: 'A', t2: 'B', est: 0.31, se: 0.11 }, { study: 's2', t1: 'B', t2: 'C', est: 0.17, se: 0.13 }, { study: 's3', t1: 'A', t2: 'C', est: 0.52, se: 0.17 }];
const scaled = (rows, s) => rows.map(r => ({ ...r, est: r.est * s, se: r.se * s }));
const stat = t => (t && Number.isFinite(t.statistic) ? t.statistic : null);

test('one study per comparison: every centred effect is 0, so no small-study test is reported', { todo: 'decision needed: changes a Begg statistic that equals netmeta today' }, () => {
  for (const s of [1, 0.01, 7]) {
    const f = D.analyse(scaled(triangle, s), { model: 'common' }).funnel;
    assert.ok(f.points.every(p => p.TEadj === 0), `unit x${s}: centred effects ${f.points.map(p => p.TEadj).join(', ')}`);
    for (const k of ['egger', 'begg']) assert.ok(!Number.isFinite(f.tests[k].p), `unit x${s}: ${k} p-value ${f.tests[k].p} printed`);
  }
});

test('the funnel tests do not change with the outcome unit', { todo: 'decision needed: changes a Begg statistic that equals netmeta today' }, () => {
  const rows = [...triangle, { study: 's4', t1: 'A', t2: 'B', est: 0.22, se: 0.2 }, { study: 's5', t1: 'A', t2: 'B', est: 0.41, se: 0.09 }, { study: 's6', t1: 'B', t2: 'C', est: 0.02, se: 0.21 },
    { study: 's7', t1: 'A', t2: 'D', est: 0.6, se: 0.15 }, { study: 's8', t1: 'C', t2: 'D', est: 0.05, se: 0.19 }, { study: 's9', t1: 'B', t2: 'D', est: 0.33, se: 0.14 }, { study: 's10', t1: 'A', t2: 'B', est: 0.36, se: 0.12 }];
  const base = D.analyse(rows, { model: 'common' }).funnel.tests;
  for (const s of [1e-3, 0.01, 100, 1e7]) {
    const t = D.analyse(scaled(rows, s), { model: 'common' }).funnel.tests;
    for (const k of ['egger', 'begg', 'thompson']) assert.ok(Math.abs(stat(t[k]) - stat(base[k])) < 1e-6, `${k} statistic ${stat(t[k])} in unit x${s}, ${stat(base[k])} in unit x1`);
  }
});
