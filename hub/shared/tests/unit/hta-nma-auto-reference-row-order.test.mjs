// HTA Pro network meta-analysis panel, reference "Auto (most connected)": when two or more treatments are equally
// connected, NetworkMetaAnalysis.findMostConnectedTreatment() returned whichever of them came first in the input
// rows. The same arms in another row order therefore got another reference. For the plain NMA that only changes
// the orientation of the table, but the common-interaction network meta-regression (one coefficient shared by
// every treatment AGAINST THE REFERENCE) is a different model for each reference, so the same data gave
// different treatment effects and a different interaction coefficient depending on row order, with nothing said.
// Class: row-order dependence of regression output (reported for multinma relative_effects() in the 23 Dec 2026
// audit register, row 1; that R claim is not re-tested here).
// After the fix a tie is broken by the treatment label (smallest in plain string order), never by row position.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const { NetworkMetaAnalysis } = loadHTA([...CORE, 'engine/nma.js'], ['NetworkMetaAnalysis'], { AlmTail });

// A, B and C each appear in 7 two-arm studies' worth of connections? No: A 7, B 7, C 6 -> A and B tie.
const ARMS = [['s1', 'A', 10, 100, 50], ['s1', 'B', 20, 100, 50], ['s2', 'A', 12, 100, 60], ['s2', 'B', 30, 100, 60],
  ['s3', 'A', 3, 50, 40], ['s3', 'B', 5, 50, 40], ['s4', 'A', 9, 90, 70], ['s4', 'B', 31, 90, 70],
  ['s5', 'A', 9, 90, 45], ['s5', 'C', 25, 90, 45], ['s6', 'A', 10, 80, 65], ['s6', 'C', 25, 80, 65],
  ['s7', 'A', 10, 80, 35], ['s7', 'C', 15, 80, 35], ['s8', 'B', 20, 80, 35], ['s8', 'C', 25, 80, 35],
  ['s9', 'B', 22, 80, 62], ['s9', 'C', 35, 80, 62], ['s10', 'B', 22, 80, 52], ['s10', 'C', 30, 80, 52]]
  .map(([study, treatment, events, n, covariate]) => ({ study, treatment, events, n, covariate }));
const ORDERS = {
  'as entered': ARMS.map((_, i) => i),
  reversed: ARMS.map((_, i) => ARMS.length - 1 - i),
  shuffled: [5, 4, 0, 1, 19, 18, 9, 8, 2, 3, 13, 12, 7, 6, 10, 11, 17, 16, 15, 14],
  'B studies first': [14, 15, 16, 17, 18, 19, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
};
function fit(order, interaction, rename = t => t) {
  const data = order.map(i => ({ ...ARMS[i], treatment: rename(ARMS[i].treatment) }));
  const e = new NetworkMetaAnalysis({ method: 'frequentist', model: 'fixed', referenceArm: null });   // null = the page's "auto"
  e.setData(data, 'binary');
  const r = e.runNetworkMetaRegression(Object.fromEntries(data.map(d => [d.study, d.covariate])), { interaction });
  // every pairwise contrast at covariate 50, so fits with different references can be compared
  const at = Object.fromEntries(r.effectsAt(50).map(x => [x.treatment, x.mean])); at[r.reference] = 0;
  const pairs = {};
  for (const a of Object.keys(at)) for (const b of Object.keys(at)) if (a < b) pairs[`${b} vs ${a}`] = at[b] - at[a];
  return { reference: r.reference, pairs, interaction: r.interactions.map(x => x.mean) };
}

test('the tie is real: A and B are equally connected (7 each), C less (6)', () => {
  const n = {}; for (const a of ARMS) n[a.treatment] = (n[a.treatment] || 0) + 1;
  assert.deepEqual(n, { A: 7, B: 7, C: 6 });
});

for (const interaction of ['common', 'treatment']) {
  test(`auto reference, ${interaction} interaction: reference and every contrast are the same in any row order`, () => {
    const base = fit(ORDERS['as entered'], interaction);
    for (const [name, order] of Object.entries(ORDERS)) {
      const f = fit(order, interaction);
      assert.equal(f.reference, base.reference, `${name}: reference ${f.reference}, as entered ${base.reference}`);
      for (const k of Object.keys(base.pairs))
        assert.ok(Math.abs(f.pairs[k] - base.pairs[k]) < 1e-10, `${name}: ${k} at covariate 50 is ${f.pairs[k]}, as entered ${base.pairs[k]}`);
      if (interaction === 'common') assert.ok(Math.abs(f.interaction[0] - base.interaction[0]) < 1e-12, `${name}: interaction ${f.interaction[0]} vs ${base.interaction[0]}`);
    }
  });
}

test('a tie goes to the smallest label; a strictly more connected treatment still wins whatever its label', () => {
  assert.equal(fit(ORDERS.reversed, 'common').reference, 'A');
  // rename so that the less connected treatment has the smallest label: it must not be chosen
  const f = fit(ORDERS.reversed, 'common', t => ({ A: 'Y', B: 'Z', C: 'A' }[t]));
  assert.equal(f.reference, 'Y');
});

test('labels that are also Object.prototype property names are counted like any other', () => {
  const f = fit(ORDERS.shuffled, 'treatment', t => ({ A: 'constructor', B: 'toString', C: '__proto__' }[t]));
  assert.equal(f.reference, 'constructor');
  assert.ok(Object.values(f.pairs).every(Number.isFinite));
});
