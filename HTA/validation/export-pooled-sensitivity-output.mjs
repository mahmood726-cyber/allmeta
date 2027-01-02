// Writes HTA/validation/pooled-sensitivity-js-output.json: what the page engine (PooledSensitivity) gives for every case of the base-R fixture,
// so that HTA/validation/pooled-sensitivity-real-packages.R can compare it with dampack::run_owsa_det / run_twsa_det / owsa_tornado.
// Run from the repository root: node HTA/validation/export-pooled-sensitivity-output.mjs
import fs from 'node:fs';
import { loadHTA, CORE } from '../../hub/shared/tests/unit/_hta_load.mjs';
const { PooledSensitivity: X } = loadHTA([...CORE, 'engine/pooledModel.js', 'engine/pooledSensitivity.js'], ['PooledSensitivity']);
const fx = JSON.parse(fs.readFileSync('hub/shared/tests/unit/hta-pooled-sensitivity-r-validation.json', 'utf8'));
const out = fx.cases.map((c) => {
  const spec = Object.assign({}, c.spec, { effect: Object.assign({ se: 0.1 }, c.spec.effect), uncertainty: {} }), r = X.owsa(spec, c.ranges, c.wtp, c.n);
  if (r.errors.length) throw new Error(c.name + ': ' + r.errors.join(' '));
  return { name: c.name, spec, wtp: c.wtp, n: c.n, ranges: c.ranges, tornado: r.tornado, baseDelta: r.base.delta,
    params: r.params.map(p => ({ key: p.key, values: p.values, nmbInt: p.nmbInt, nmbComp: p.nmbComp, delta: p.delta, swing: p.swing, thresholds: p.thresholds.map(t => t.value) })),
    twsa: c.twsa.map(t => { const w = X.twsa(spec, t.a, t.b, c.wtp, t.n, t.m); if (w.errors.length) throw new Error(c.name + ' twsa: ' + w.errors.join(' ')); return { a: t.a, b: t.b, n: t.n, m: t.m, delta: w.delta, decision: w.decision, shareAdopt: w.shareAdopt }; }) };
});
fs.writeFileSync('HTA/validation/pooled-sensitivity-js-output.json', JSON.stringify({ note: 'Output of HTA/src/engine/pooledSensitivity.js for the cases of hub/shared/tests/unit/hta-pooled-sensitivity-r-validation.json; compared with dampack by pooled-sensitivity-real-packages.R', cases: out }));
console.log(out.length + ' cases written');
