// Node replay of the numerical assertions in PR #1711's MASEM browser specs.
// Run the built page's engine with synthetic participants; this does not test DOM events.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { exactRows } from '../_rbug_msem_d_ipd.mjs';

const html = readFileSync(new URL('../../../../IPD-Meta-Pro/ipd-meta-pro.html', import.meta.url), 'utf8');
const start = 'const MetaAnalyticSEM = {';
const end = '// UI function for MASEM mediation analysis';
assert.equal(html.split(start).length, 2, 'one built mediation engine');
assert.equal(html.split(end).length, 2, 'one engine/UI boundary');
assert.ok(html.indexOf(end) > html.indexOf(start));
const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const engine = vm.runInNewContext(html.slice(html.indexOf(start), html.indexOf(end)) + '\nMetaAnalyticSEM;', {
  AlmTail, getConfZ: () => 1.959963984540054, // Default 95% confidence setting; no DOM in this replay.
});
const near = (a, b) => assert.ok(Number.isFinite(a) && Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
const same = (r, k = 4) => Array.from({ length: k }, (_, i) => ({ id: `S${i}`, n: 100, r }));
function participants(studies, order = ['study', 'X', 'M', 'Y']) {
  return studies.flatMap((s, i) => exactRows(s.n, s.r, 1000 + i).map(row => {
    const scale = s.scale || [1, 1, 1], shift = s.shift || [0, 0, 0];
    const values = { study: s.id, X: row[0] * scale[0] + shift[0],
      M: row[1] * scale[1] + shift[1], Y: row[2] * scale[2] + shift[2] };
    return Object.fromEntries(order.map(key => [key, values[key]]));
  }));
}
const run = (studies, order) => engine.runMediationAnalysis(participants(studies, order));

test('M7: standardised direct and indirect effects equal the closed forms', () => {
  for (const [r, indirect, direct] of [
    [[0.7, 0.7, 0.8], 0.42549019607843147, 0.27450980392156865],
    [[0.5, 0.3, 0.4], 1 / 6, 2 / 15],
  ]) {
    const f = run(same(r));
    assert.equal(f.nStudies, 4);
    assert.equal(f.totalN, 400);
    near(f.paths.a.estimate, r[0]);
    near(f.paths.b.estimate, (r[2] - r[0] * r[1]) / (1 - r[0] ** 2));
    near(f.effects.indirect.estimate, indirect);
    near(f.effects.direct.estimate, direct);
    near(f.effects.total.estimate, indirect + direct);
  }
});

test('M6: pooled correlations and path SEs survive study-specific units and column order', () => {
  const studies = [
    { id: 'S1', n: 80, r: [0.5, 0.3, 0.4] }, { id: 'S2', n: 120, r: [0.4, 0.2, 0.5] },
    { id: 'S3', n: 60, r: [0.6, 0.35, 0.3] }, { id: 'S4', n: 150, r: [0.45, 0.25, 0.45] },
  ];
  const base = run(studies);
  // Q < 3 for X/M, so DL tau2 = 0 and weights are n - 3.
  const sw = studies.reduce((s, d) => s + d.n - 3, 0);
  const z = studies.reduce((s, d) => s + (d.n - 3) * Math.atanh(d.r[0]), 0) / sw;
  near(base.pooledCorrelations.matrix[0][1], Math.tanh(z));
  const units = studies.map((s, i) => i === 1
    ? { ...s, scale: [30000, 1e-5, 1e6], shift: [5e6, -3, 1e9] } : s);
  for (const other of [run(units), run(studies, ['Y', 'M', 'study', 'X'])]) {
    assert.equal(other.totalN, 410);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
      near(other.pooledCorrelations.matrix[i][j], base.pooledCorrelations.matrix[i][j]);
    for (const p of ['a', 'b', 'cPrime']) {
      near(other.paths[p].estimate, base.paths[p].estimate);
      near(other.paths[p].se, base.paths[p].se);
    }
    near(other.effects.indirect.se, base.effects.indirect.se);
  }
});

test('M6: path a uses the SE of the pooled correlation', () => {
  const f = run(same([0.3, 0.3, 0.3], 20));
  assert.equal(f.nStudies, 20);
  assert.equal(f.totalN, 2000);
  // Current main propagates stage-1 variance by the delta method. Check the
  // exact Fisher-z reference instead of the draft's broad .0195 to .0225 band.
  near(f.paths.a.se, (1 - 0.3 ** 2) / Math.sqrt(20 * 97));
});
