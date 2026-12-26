// multilevel-ma/influence-engine.js (leave-one-study-out Cook's distance and DFBETAS, orchard plot)
// against metafor 4.8-0 cooks.distance / dfbetas with cluster = study (reestimate = TRUE).
// Reference: multilevel-influence-reference.R -> multilevel-influence-reference.json
// (dat.konstantopoulos2011, 56 effects in 11 districts; dat.assink2016, 100 effects in 17 studies).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const ctx = vm.createContext({}); ctx.window = ctx;
vm.runInContext(read('shared/multilevel-reml.js'), ctx, { filename: 'shared/multilevel-reml.js' });
vm.runInContext(read('multilevel-ma/influence-engine.js'), ctx, { filename: 'multilevel-ma/influence-engine.js' });
const E = ctx.AlmMlmaInfluence;
const ref = JSON.parse(read('hub/shared/tests/unit/multilevel-influence-reference.json'));
const toRows = c => c.rows.map(r => ({ cluster: r[0], y: r[1], v: r[2] }));

for (const [name, c] of Object.entries(ref)) {
  test(`${name}: Cook's distance and DFBETAS equal metafor to 1e-5 (relative)`, () => {
    const r = E.influence(toRows(c));
    assert.ok(Math.abs(r.full.mu - c.mu) < 1e-6 && Math.abs(r.full.se - c.se) < 1e-6);
    assert.equal(r.rows.length, c.ids.length);
    r.rows.forEach((x, i) => {
      assert.equal(x.cluster, c.ids[i]);
      assert.ok(Math.abs(x.cook - c.cook[i]) <= 1e-5 * Math.max(1e-3, c.cook[i]), `cook ${x.cluster}: ${x.cook} vs ${c.cook[i]}`);
      assert.ok(Math.abs(x.dfbetas - c.dfbetas[i]) <= 1e-5 * Math.max(1e-2, Math.abs(c.dfbetas[i])), `dfbetas ${x.cluster}: ${x.dfbetas} vs ${c.dfbetas[i]}`);
    });
  });
}

test('refuses fewer than 3 studies; the CSV neutralises formula labels', () => {
  assert.throws(() => E.influence([{ cluster: 'a', y: 0.1, v: 0.01 }, { cluster: 'b', y: 0.2, v: 0.01 }]), /at least 3/);
  const r = E.influence(toRows(ref.konstantopoulos2011).map((x, i) => i < 4 ? { ...x, cluster: '=cmd' } : x));
  assert.match(E.csv(r), /"'=cmd"/);
});

test('orchard plot is an svg with one circle per effect plus the pooled estimate', () => {
  const rows = toRows(ref.konstantopoulos2011);
  const s = E.orchard(rows, { mu: 0.18, ciLo: 0.02, ciHi: 0.35, piLo: -0.3, piHi: 0.66 });
  assert.match(s, /^<svg /);
  assert.equal((s.match(/<circle/g) || []).length, rows.length + 1);
  assert.doesNotMatch(s, /NaN/);
});
