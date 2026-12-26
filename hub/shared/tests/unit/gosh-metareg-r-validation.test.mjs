// gosh-metareg vs R: every subset fit of the page against metafor::rma(yi, sei=, mods=~mod,
// method="DL"), one R call per subset (gosh-metareg-r-validation.R -> .json; R 4.5.1,
// metafor 4.8-0). 9 data sets, 41,813 subsets of >= 3 studies, 41,791 with a slope.
//  - two data sets carry R's answer for every subset (b0, b1, SE(b1), tau2, I2, and which
//    subsets have no slope because the moderator is constant in them);
//  - for the others the JSON carries what the page shows (number of subsets fitted, median,
//    mean, SD and share of positive slopes) plus the sum of |value| over all subsets for each
//    of the five quantities, which pins every subset fit at once.
// Fault found and fixed here: the fit used the raw moderator in the normal equations, so a
// moderator far from 0 relative to its spread lost digits (1e7 + latitude: slope and SE wrong
// from the 4th significant digit). The slope does not depend on the moderator's origin, so
// the reference is the fit at the plain latitude. metafor gives no slope at all there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage } from './helpers/page-vm.mjs';

const R = JSON.parse(readFileSync(new URL('./gosh-metareg-r-validation.json', import.meta.url), 'utf8'));
const page = () => {
  const p = loadPage('gosh-metareg/index.html', { pick: s => /function wls/.test(s) });
  p.ctx.setTimeout = fn => { queueMicrotask(fn); return 0; };   // run() yields with setTimeout(0)
  return p;
};
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
const subsets = function* (rows) {
  const k = rows.length;
  for (let m = 1; m < (1 << k); m++) {
    const sub = []; for (let i = 0; i < k; i++) if (m & (1 << i)) sub.push(rows[i]);
    if (sub.length >= 3) yield [m, sub];
  }
};
const rowsOf = s => s.te.map((t, i) => ({ te: t, se: s.se[i], mod: s.mod[i] }));

test('gosh-metareg: reference is metafor, 9 data sets', () => {
  assert.match(R._reference, /metafor 4\.8/);
  assert.equal(Object.keys(R.sets).length, 9);
  assert.equal(Object.values(R.sets).reduce((a, s) => a + s.n_subsets, 0), 41813);
  assert.equal(Object.values(R.sets).reduce((a, s) => a + s.n_fitted, 0), 41791);
});

for (const [name, s] of Object.entries(R.sets)) {
  test(`gosh-metareg ${name}: every subset fit = metafor rma(mods=~mod, method="DL")`, () => {
    const p = page(), rows = rowsOf(s);
    const at = s.mask ? new Map(s.mask.map((m, i) => [m, i])) : null;
    let n = 0; const sum = [0, 0, 0, 0, 0], bs = [];
    for (const [m, sub] of subsets(rows)) {
      n++;
      const r = p.ctx.wls(sub);
      if (at) {
        const j = at.get(m);
        assert.equal(r === null, s.b1[j] === null, `${name} subset ${m}: slope available on the page ${r !== null}, in R ${s.b1[j] !== null}`);
        if (r) {
          assert.ok(rel(r.b1, s.b1[j]) < 1e-9, `${name} subset ${m} b1 ${r.b1} vs ${s.b1[j]}`);
          assert.ok(Math.abs(r.b0 - s.b0[j]) < 1e-9 * Math.max(1, Math.abs(s.b0[j])), `${name} subset ${m} b0 ${r.b0} vs ${s.b0[j]}`);
          assert.ok(rel(r.seB1, s.se_b1[j]) < 1e-9, `${name} subset ${m} se ${r.seB1} vs ${s.se_b1[j]}`);
          assert.ok(Math.abs(r.tau2 - s.tau2[j]) < 1e-9 * Math.max(1e-3, s.tau2[j]), `${name} subset ${m} tau2 ${r.tau2} vs ${s.tau2[j]}`);
          assert.ok(Math.abs(r.I2 - s.I2[j]) < 1e-7, `${name} subset ${m} I2 ${r.I2} vs ${s.I2[j]}`);
        }
      }
      if (!r) continue;
      bs.push(r.b1);
      [r.b0, r.b1, r.seB1, r.tau2, r.I2].forEach((x, q) => { sum[q] += Math.abs(x); });
    }
    assert.equal(n, s.n_subsets);
    assert.equal(bs.length, s.n_fitted, `${name}: subsets with a slope`);
    ['b0', 'b1', 'se_b1', 'tau2', 'I2'].forEach((q, i) =>
      assert.ok(rel(sum[i], s.sum_abs[i]) < 1e-8, `${name} sum |${q}| ${sum[i]} vs ${s.sum_abs[i]}`));
    const w = p.ctx.wls(rows);
    assert.ok(rel(w.b1, s.whole[1]) < 1e-9 && rel(w.seB1, s.whole[2]) < 1e-9, `${name} all studies`);
  });

  test(`gosh-metareg ${name}: the summary the page shows = R over the same subsets`, async () => {
    const p = page();
    p.el('src').value = s.te.map((t, i) => `${t}, ${s.se[i]}, ${s.mod[i]}, S${i + 1}`).join('\n');
    p.el('min-k').value = '3';
    p.fire('btn-run');
    for (let i = 0; i < 200 && !p.ctx.__almLastMetaregGosh(); i++) await new Promise(r => setImmediate(r));
    const g = p.ctx.__almLastMetaregGosh();
    assert.ok(g, 'run finished');
    assert.equal(g.n_subsets_fitted, s.n_fitted);
    assert.ok(rel(g.slope_median, s.slope_median) < 1e-8, `median ${g.slope_median} vs ${s.slope_median}`);
    assert.ok(rel(g.slope_mean, s.slope_mean) < 1e-8, `mean ${g.slope_mean} vs ${s.slope_mean}`);
    assert.ok(rel(g.slope_sd, s.slope_sd) < 1e-8, `sd ${g.slope_sd} vs ${s.slope_sd}`);
    assert.ok(Math.abs(g.prop_positive - s.prop_positive) < 1e-12);
  });
}

test('gosh-metareg: a moderator far from 0 (1e7 + latitude) gives the same slope, SE, tau2 and I2', () => {
  const p = page(), s = R.sets.bcg_ablat;
  assert.deepEqual(R.bcg_ablat_plus_1e7_metafor, [null, null, null, null, null], 'metafor has no slope here');
  const r = p.ctx.wls(rowsOf(s).map(x => ({ ...x, mod: 1e7 + x.mod })));
  assert.ok(r, 'the page fits it');
  assert.ok(rel(r.b1, s.whole[1]) < 1e-9, `b1 ${r.b1} vs ${s.whole[1]}`);
  assert.ok(rel(r.seB1, s.whole[2]) < 1e-9, `se ${r.seB1} vs ${s.whole[2]}`);
  assert.ok(rel(r.tau2, s.whole[3]) < 1e-9, `tau2 ${r.tau2} vs ${s.whole[3]}`);
  assert.ok(Math.abs(r.I2 - s.whole[4]) < 1e-7);
  // intercept moves by b1 * 1e7
  assert.ok(Math.abs((r.b0 + r.b1 * 1e7) - s.whole[0]) < 1e-6 * Math.abs(r.b1 * 1e7));
});
