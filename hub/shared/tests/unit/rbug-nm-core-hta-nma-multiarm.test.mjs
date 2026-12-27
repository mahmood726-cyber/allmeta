// [R-package bug bench, lane nm-core] HTA Pro network meta-analysis (HTA/src/engine/nma.js, frequentist path used
// by the Advanced synthesis and Beginner panels): a study with three or more arms contributes contrasts that share
// its baseline arm, so they are correlated. The fit treated them as independent, which gives different estimates
// and too-small standard errors, and makes the answer depend on which arm is listed first. Same class as a fault
// seen in R network meta-analysis packages (netmeta register row 15; multi-arm handling rows 27, 28).
// Reference: R netmeta 3.4-0 (rbug-nm-core-hta-nma-multiarm.R).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE, readFixture } from './_hta_load.mjs';

const require = createRequire(import.meta.url);
const AlmTail = require('../../../../shared/upper-tail.js');
const AlmMaCore = require('../../../../shared/ma-core.js');
const { NetworkMetaAnalysis } = loadHTA([...CORE, 'engine/nma.js'], ['NetworkMetaAnalysis'], { AlmTail, AlmMaCore });
const fx = readFixture('rbug-nm-core-hta-nma-multiarm.json');
const arms = fx.study.map((study, i) => ({ study, treatment: fx.treatment[i], n: fx.n[i], events: fx.events[i] }));

function fit(data) {
  const e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed', referenceArm: 'A' });
  e.setData(data, 'binary');
  const r = e.runFrequentistNMA();
  return { ...Object.fromEntries(r.effects.map(x => [x.treatment, x])), Q: r.Q, df: r.df };
}
// every order of the arms inside each multi-arm study
const reorder = k => { const by = new Map(); arms.forEach(a => by.set(a.study, [...(by.get(a.study) || []), a])); return [...by.values()].flatMap(list => { const m = k % list.length; return list.slice(m).concat(list.slice(0, m)); }); };

test('HTA NMA: effects, standard errors and Q with multi-arm studies equal netmeta', () => {
  const r = fit(arms);
  fx.treatments.forEach((t, i) => {
    assert.ok(Math.abs(r[t].mean - fx.effect[i]) < 1e-8, `${t} vs A: ${r[t].mean}, netmeta ${fx.effect[i]}`);
    assert.ok(Math.abs(r[t].se - fx.se[i]) < 1e-8, `SE ${t} vs A: ${r[t].se}, netmeta ${fx.se[i]}`);
  });
  assert.ok(Math.abs(r.Q - fx.Q[0]) < 1e-8, `Q ${r.Q}, netmeta ${fx.Q[0]}`);
  assert.equal(r.df, fx.df[0]);
});

test('HTA NMA: the result does not depend on which arm of a multi-arm study is listed first', () => {
  const base = fit(arms);
  for (const k of [1, 2, 3]) {
    const r = fit(reorder(k));
    for (const t of fx.treatments) {
      assert.ok(Math.abs(r[t].mean - base[t].mean) < 1e-9, `arm rotation ${k}, ${t} vs A: ${r[t].mean} against ${base[t].mean}`);
      assert.ok(Math.abs(r[t].se - base[t].se) < 1e-9, `arm rotation ${k}, SE ${t} vs A: ${r[t].se} against ${base[t].se}`);
    }
    assert.ok(Math.abs(r.Q - base.Q) < 1e-9, `arm rotation ${k}, Q ${r.Q} against ${base.Q}`);
  }
});

test('HTA NMA: a network of two-arm studies is fitted as before', () => {
  const two = arms.filter(a => !['s1', 's6'].includes(a.study)), r = fit(two);
  // independent inverse-variance fit computed here
  const lor = (a, b) => ({ y: Math.log((b.events / (b.n - b.events)) / (a.events / (a.n - a.events))), v: 1 / a.events + 1 / (a.n - a.events) + 1 / b.events + 1 / (b.n - b.events) });
  const st = ['s2', 's3', 's4', 's5'].map(s => two.filter(a => a.study === s)).map(([a, b]) => ({ a: a.treatment, b: b.treatment, ...lor(a, b) }));
  const x = c => [(c.b === 'B') - (c.a === 'B'), (c.b === 'C') - (c.a === 'C')];
  let m = [[0, 0], [0, 0]], g = [0, 0];
  for (const c of st) { const xi = x(c); for (let i = 0; i < 2; i++) { g[i] += xi[i] * c.y / c.v; for (let j = 0; j < 2; j++) m[i][j] += xi[i] * xi[j] / c.v; } }
  const det = m[0][0] * m[1][1] - m[0][1] * m[1][0], B = (m[1][1] * g[0] - m[0][1] * g[1]) / det, C = (m[0][0] * g[1] - m[1][0] * g[0]) / det;
  assert.ok(Math.abs(r.B.mean - B) < 1e-10 && Math.abs(r.C.mean - C) < 1e-10);
  assert.ok(Math.abs(r.B.se - Math.sqrt(m[1][1] / det)) < 1e-10);
});
