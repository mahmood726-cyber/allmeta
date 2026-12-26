// crossed-ma/influence.js against metafor 4.8-0 cooks.distance / dfbetas with cluster = (reestimate = TRUE).
// Reference: crossed-influence-reference.R -> crossed-influence-reference.json: a simulated crossed
// study x species model with a moderator (cluster = study) and dat.konstantopoulos2011 with moderator year,
// nested district/school (cluster = district; two coefficients, Cook's distance uses the full covariance matrix).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const ctx = vm.createContext({}); ctx.window = ctx;
vm.runInContext(read('shared/crossed-ma.js'), ctx, { filename: 'shared/crossed-ma.js' });
vm.runInContext(read('crossed-ma/influence.js'), ctx, { filename: 'crossed-ma/influence.js' });
const E = ctx.AlmCrossedInfluence;
const ref = JSON.parse(read('hub/shared/tests/unit/crossed-influence-reference.json'));
const input = c => ({ yi: c.yi, vi: c.vi, columns: c.cols, mods: { [c.modname]: c.mod }, terms: c.terms.split(','), method: 'REML' });

for (const [name, c] of Object.entries(ref)) {
  test(`${name}: Cook's distance and DFBETAS equal metafor (1e-4 relative)`, () => {
    const r = E.influence(input(c), c.cluster);
    assert.equal(JSON.stringify(r.rows.map(x => x.cluster).sort()), JSON.stringify([...c.ids].sort()));
    r.rows.forEach(x => {
      const i = c.ids.indexOf(x.cluster);
      assert.ok(!x.error, x.error);
      assert.ok(Math.abs(x.cook - c.cook[i]) <= 1e-4 * Math.max(1e-2, c.cook[i]), `cook ${x.cluster}: ${x.cook} vs ${c.cook[i]}`);
      const want = [].concat(c.dfbetas[i]);
      want.forEach((w, a) => assert.ok(Math.abs(x.dfbetas[a] - w) <= 1e-4 * Math.max(1e-2, Math.abs(w)), `dfbetas ${x.cluster}[${a}]: ${x.dfbetas[a]} vs ${w}`));
    });
  });
}
test('refuses known matrices and fewer than 3 clusters; csv neutralises formulas', () => {
  const c = ref.crossed;
  assert.throws(() => E.influence({ ...input(c), R: { species: [] } }, 'study'), /known correlation/);
  const small = { ...input(c), columns: { ...c.cols, study: c.cols.study.map((s, i) => i % 2 ? 'a' : 'b') } };
  assert.throws(() => E.influence(small, 'study'), /at least 3/);
  const r = E.influence(input(c), 'study'); r.rows[0].cluster = '=x';
  assert.match(E.csv(r), /"'=x"/);
});

test('a refit that did not converge is flagged, and the CSV says why a row is empty', () => {
  const c = ref.crossed, C = ctx.AlmCrossedMa, fit = C.fit; let n = 0;
  try {
    C.fit = x => { n++; if (n === 3) throw new Error('no fit, here'); const f = fit(x); if (n === 2) f.converged = false; return f; };
    const r = E.influence(input(c), 'study'), lines = E.csv(r).split('\n');
    assert.equal(r.rows[0].converged, false);
    assert.equal(r.rows[2].converged, true);
    assert.match(lines[1], /did not converge/);
    assert.match(lines[2], /"no fit, here"$/);
    assert.ok(!/converge/.test(lines[3]));
  } finally { C.fit = fit; }
});
