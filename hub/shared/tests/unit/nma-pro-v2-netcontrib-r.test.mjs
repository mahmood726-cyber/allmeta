// nma-pro-v2: the contribution matrix (Contribution Matrix and Evidence Flow panels) equals netmeta::netcontrib.
// Until 2026-12-26 it was |(X'Si X)^-1 X'Si| rescaled to 100% per column: 35.8% instead of 53.1% for the trials of
// individual counselling vs no contact in the built-in smoking data, and no row at all for a comparison that only a
// multi-arm trial makes without its first arm. Reference values: nma-pro-v2-netcontrib-r.json (R call in the file).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadNmaPro, effectRow } from './helpers/nma-pro-vm.mjs';

const get = loadNmaPro(), F = get('FrequentistNMA'), C = get('ContributionMatrix'), EF = get('EvidenceFlow');
const { networks } = JSON.parse(readFileSync(new URL('./nma-pro-v2-netcontrib-r.json', import.meta.url), 'utf8'));
const pair = label => label.split(' vs ').sort().join(' vs ');
function contributions(rows, reference, tau2, withFit = true) {
  const processed = F.calcEffects(rows.map(r => effectRow(...r)), 'MD', 'haldane');
  const matrices = F.buildMatrices(processed, reference, { effectMeasure: 'MD' });
  return C.calculate(processed, matrices, tau2, withFit ? F.fitGLS(matrices, tau2) : null);
}

for (const [name, net] of Object.entries(networks)) {
  test(`contribution matrix = netcontrib(shortestpath), every reference: ${name} (${net.note})`, () => {
    const R = Object.fromEntries(Object.entries(net.netcontrib).map(([row, cols]) =>
      [pair(row), Object.fromEntries(Object.entries(cols).map(([c, v]) => [pair(c), v]))]));
    const direct = Object.keys(Object.values(R)[0]).sort();
    for (const ref of new Set(net.rows.flatMap(r => [r[1], r[2]]))) for (const withFit of [true, false]) {
      const r = contributions(net.rows, ref, net.tau2, withFit);
      assert.equal(r.applicable, true, r.reason);
      assert.deepEqual([...r.edges].sort(), direct, 'one row per direct comparison, multi-arm trials included');
      r.contrastLabels.forEach((label, j) => r.contributions.forEach(c => {
        const want = R[pair(label)][c.edge];
        assert.ok(Math.abs(c.values[j] - want) < 1e-6, `${label}, from ${c.edge}: page ${c.values[j]}, netcontrib ${want}`);
      }));
    }
  });
}

test('star network: each estimate comes wholly from its own trials', () => {
  const r = contributions(networks.star.rows, 'P', networks.star.tau2);
  r.contrastLabels.forEach((l, j) => r.contributions.forEach(c => assert.ok(Math.abs(c.values[j] - (c.edge === pair(l) ? 100 : 0)) < 1e-9)));
  assert.equal(EF.analyze(r).leastSupported.length, 0);
});

test('direct evidence counts trials, a multi-arm trial once for each pair of its arms', () => {
  const rows = networks.multiarm34.rows, r = contributions(rows, 'A', networks.multiarm34.tau2);
  for (const d of r.directEvidence) assert.equal(d.nStudies, new Set(rows.filter(x => pair(`${x[1]} vs ${x[2]}`) === d.comparison).map(x => x[0])).size, d.comparison);
});

test('disconnected network, or a model that cannot be fitted: refused with a reason, no numbers', () => {
  const r = contributions([['s1', 'A', 'B', 0.1, 0.2], ['s2', 'A', 'B', 0.2, 0.2], ['s3', '<b>C', 'D', 0.1, 0.2]], 'A', 0.1, false);
  assert.equal(r.applicable, false);
  assert.equal(r.contributions, undefined);
  assert.match(r.reason, /disconnected \(.*A, B/);
  assert.ok(!C.renderHTML(r).includes('<b>C') && C.renderHTML(r).includes('disconnected'));
  assert.equal(EF.analyze(r).message, r.reason);
  const p = F.calcEffects([effectRow('a', 'A', 'B', 0.1, 0.2), effectRow('b', 'B', 'C', 0.1, 0.2)], 'MD', 'haldane'), m = F.buildMatrices(p, 'A', { effectMeasure: 'MD' });
  assert.equal(C.calculate(p, m, 0, { Si: [[NaN, 0], [0, 1]] }).applicable, false);
});
