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
const ONE_MULTI = [['S1', 0.1984, 0.0359], ['S2', 0.3914, 0.0652], ['S3', -0.1234, 0.0663], ['S3', 0.2825, 0.0278], ['S3', 0.0999, 0.0382], ['S3', -0.1124, 0.017], ['S3', -0.1851, 0.0607], ['S4', 0.3629, 0.0146], ['S5', 0.0125, 0.0621], ['S6', -0.227, 0.0459]]
  .map(r => ({ cluster: r[0], y: r[1], v: r[2] }));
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

// Six studies, only S3 with more than one effect. Without S3 every study has one effect, so REML determines only the
// SUM of the two variances; the DFBETAS denominator needs the split (metafor 4.8-0 gives -0.628 or -0.629 from two
// starting points, an earlier version of this page -0.718). The estimate and Cook's distance do not depend on the split.
test('DFBETAS is withheld when the refit cannot separate the two variances; Cook\'s distance stays', () => {
  const d = ONE_MULTI;
  const r = E.influence(d);
  const x = r.rows.find(z => z.cluster === 'S3');
  assert.ok(Math.abs(x.cook - 0.413145) < 1e-5, `cook ${x.cook}`);
  assert.ok(Number.isNaN(x.dfbetas), `dfbetas ${x.dfbetas}`);
  assert.match(x.note, /one effect/);
  assert.ok(Number.isNaN(x.sigma2Between) && Number.isNaN(x.sigma2Within));
  r.rows.filter(z => z.cluster !== 'S3').forEach(z => assert.ok(Number.isFinite(z.dfbetas) && !z.note));
  assert.match(E.csv(r).split('\n').find(l => l.startsWith('"S3"')), /one effect/);
  // One effect in every study: V depends on the sum only, in the full data too, so DFBETAS is defined.
  const single = d.filter((z, i) => d.findIndex(w => w.cluster === z.cluster) === i);
  E.influence(single).rows.forEach(z => assert.ok(Number.isFinite(z.dfbetas)));
});

test('orchard plot: circle area is proportional to precision, and nothing is drawn outside the plot', () => {
  const rows = [{ cluster: 'a', y: -5, v: 0.04 }, { cluster: 'b', y: -5.4, v: 0.01 }, { cluster: 'c', y: -4.8, v: 0.16 }];
  const s = E.orchard(rows, { mu: -5.1, ciLo: -5.4, ciHi: -4.9, piLo: -5.9, piHi: -4.4 });
  const r = [...s.matchAll(/<circle [^>]* r="([\d.]+)" fill="#2a6fb0"/g)].map(m => +m[1]);
  assert.equal(r.length, 3);
  assert.ok(Math.abs((r[1] / r[0]) ** 2 - 2) < 0.01 && Math.abs((r[0] / r[2]) ** 2 - 2) < 0.01, `radii ${r}`);
  [...s.matchAll(/ (?:x|x1|x2|cx)="(-?[\d.]+)"/g)].forEach(m => assert.ok(+m[1] >= 0 && +m[1] <= 640, `x = ${m[1]}`));
});
