// HTA Pro network meta-analysis, continuous outcomes (HTA/src/engine/nma.js): in a study with three or more arms
// each SMD was scaled by the SD of its own two arms, so the contrasts did not add up and the result still depended
// on which arm was listed first. Reference: R netmeta 3.4-0 (rbug-nm-core-hta-nma-multiarm-smd.R).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE, readFixture } from './_hta_load.mjs';

const require = createRequire(import.meta.url);
const AlmTail = require('../../../../shared/upper-tail.js');
const AlmMaCore = require('../../../../shared/ma-core.js');
const { NetworkMetaAnalysis } = loadHTA([...CORE, 'engine/nma.js'], ['NetworkMetaAnalysis'], { AlmTail, AlmMaCore });
const fx = readFixture('rbug-nm-core-hta-nma-multiarm-smd.json');
const arms = fx.study.map((study, i) => ({ study, treatment: fx.treatment[i], n: fx.n[i], mean: fx.mean[i], sd: fx.sd[i] }));

function fit(data) {
  const e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed', referenceArm: 'A' });
  e.setData(data, 'continuous');
  const r = e.runFrequentistNMA();
  return { ...Object.fromEntries(r.effects.map(x => [x.treatment, x])), Q: r.Q, df: r.df };
}
const reorder = k => { const by = new Map(); arms.forEach(a => by.set(a.study, [...(by.get(a.study) || []), a])); return [...by.values()].flatMap(list => { const m = k % list.length; return list.slice(m).concat(list.slice(0, m)); }); };

test('HTA NMA SMD: effects, standard errors and Q with multi-arm studies equal netmeta', () => {
  const r = fit(arms);
  fx.treatments.forEach((t, i) => {
    assert.ok(Math.abs(r[t].mean - fx.effect[i]) < 1e-8, `${t} vs A: ${r[t].mean}, netmeta ${fx.effect[i]}`);
    assert.ok(Math.abs(r[t].se - fx.se[i]) < 1e-8, `SE ${t} vs A: ${r[t].se}, netmeta ${fx.se[i]}`);
  });
  assert.ok(Math.abs(r.Q - fx.Q[0]) < 1e-8, `Q ${r.Q}, netmeta ${fx.Q[0]}`);
  assert.equal(r.df, fx.df[0]);
});

test('HTA NMA SMD: the result does not depend on which arm of a multi-arm study is listed first', () => {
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

test('HTA NMA SMD: a two-arm study keeps the SD pooled over its own two arms', () => {
  const [a, b] = arms.filter(x => x.study === 's2'), e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed', referenceArm: 'A' });
  e.setData([a, b], 'continuous');
  const want = e.calculateSMD(a.mean, a.sd, a.n, b.mean, b.sd, b.n), got = e.runFrequentistNMA().effects[0];
  assert.ok(Math.abs(got.mean - want.d) < 1e-12 && Math.abs(got.se - want.se) < 1e-12);
});
