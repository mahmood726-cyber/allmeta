// component-nma main panel: results must not depend on the unit of the outcome.
// Multiplying every effect and SE by c multiplies estimates and SEs by c, tau2 by c^2 and leaves Q, Q.standard and
// Q.diff unchanged. The main panel's matrix inverse had a fixed pivot floor of 1e-14, so with SEs of about 3e7 or
// more (costs in a small currency unit, counts per litre) X'WX fell below the floor: first the standard-NMA Q and
// the additivity test silently went missing, then the whole fit was refused as "singular - check that components
// are identifiable", although the components are identifiable. Same class of fault as a fixed-cutoff pseudoinverse.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../../../component-nma/index.html', import.meta.url), 'utf8');
const ctx = vm.createContext({ document: { getElementById: () => null } });
vm.runInContext(html.slice(html.indexOf('    // Cycle 7.1'), html.indexOf('    function run()')), ctx);

const BASE = [
  ['drug+exercise', 'control', -0.45, 0.12], ['drug', 'control', -0.30, 0.10], ['exercise', 'control', 0.20, 0.11],
  ['drug+education', 'control', -0.9, 0.15], ['education', 'control', -0.1, 0.2], ['drug+exercise', 'drug', -0.5, 0.13],
  ['exercise+education', 'control', -0.33, 0.14], ['drug', 'control', 0.1, 0.1],
];
const OPTS = { inactive: 'control', complex: ['drug+exercise+education'], compare: [['drug+exercise', 'education']] };
function run(c, model) {
  const text = BASE.map((r) => `${r[0]} | ${r[1]} | ${r[2] * c} | ${r[3] * c}`).join('\n');
  const res = ctx.cnmaResults(ctx.parse(text, 'control'), { ...OPTS, model });
  const eff = [...res.compRows, ...res.intRows, ...res.complexRows, ...res.compareRows].flatMap((r) => [r.e / c, r.se / c, r.lo / c, r.hi / c]);
  return { eff, tau2: res.tau2 / (c * c), Q: res.Q, Qs: res.Q_standard, Qd: res.Q_diff, standardFailed: res.standardFailed };
}
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));

for (const model of ['common', 'random']) {
  test(`component-nma main panel (${model}): the same result in every unit, effects and SEs multiplied by 1e-12 to 1e12`, () => {
    const ref = run(1, model);
    assert.equal(ref.standardFailed, false);
    assert.ok(ref.tau2 > 0.05, 'the example is heterogeneous, so the random-effects weights matter');
    let worst = 0;
    for (const c of [1e-12, 1e-8, 1e-4, 1e-2, 100, 1e5, 1e7, 3e7, 1e8, 1e9, 1e10, 1e12]) {
      let r;
      assert.doesNotThrow(() => { r = run(c, model); }, `refused at scale ${c}`);
      assert.equal(r.standardFailed, false, `standard NMA Q missing at scale ${c}`);
      const d = Math.max(...r.eff.map((x, i) => rel(x, ref.eff[i])), rel(r.tau2, ref.tau2), rel(r.Q, ref.Q), rel(r.Qs, ref.Qs), rel(r.Qd, ref.Qd));
      worst = Math.max(worst, d);
      assert.ok(d < 1e-8, `scale ${c}: largest relative difference ${d}`);
    }
    console.log(`component-nma main panel ${model}: largest relative difference across units ${worst.toExponential(2)}`);
  });
}

test('component-nma main panel: components that are not identifiable are still refused in every unit', () => {
  for (const c of [1e-8, 1, 1e8, 1e12]) {
    const text = [['a+b', 'control', 1, 0.1], ['a+b', 'control', 1.2, 0.2]].map((r) => `${r[0]} | ${r[1]} | ${r[2] * c} | ${r[3] * c}`).join('\n');
    assert.throws(() => ctx.cnmaResults(ctx.parse(text, 'control'), { model: 'random', inactive: 'control' }), /not identifiable/);
  }
});
