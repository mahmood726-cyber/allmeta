// cross-network: one comparison written under two labels is pooled as two contrasts; the page must say so.
// Class: rows of one comparison silently split or merged by their label (23 Dec audit of NMA packages: BUGSnet B01,
// B vs A is not the inverse of A vs B; BUGSnet B03, "Drug A" matched "Drug AB"; multinma 13, names that differ only
// by ":" or brackets merged). cross-network keys each row by its contrast label exactly as written: that never merges
// two different labels (pinned below), but "B_vs_A" beside "A_vs_B", or "a_vs_b", became a second contrast with its
// own anchor and no message, and the first contrast lost those rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const X = require('../../../../shared/cross-network-synthesis.js');

const ROWS = `A_vs_B, -0.30, 0.020, rct
A_vs_B, -0.28, 0.025, rct
A_vs_B, -0.32, 0.018, rct
A_vs_B, -0.31, 0.008, ipd
A_vs_B, -0.55, 0.014, obs
A_vs_B, -0.50, 0.012, obs
A_vs_C, -0.45, 0.024, rct
A_vs_C, -0.48, 0.022, rct
A_vs_C, -0.62, 0.014, obs`.split('\n').map(l => { const p = l.split(', '); return { contrast: p[0], yi: +p[1], vi: +p[2], design: p[3] }; });
const relabel = (i, contrast, flip) => ROWS.map((r, k) => (k === i ? { ...r, contrast, yi: flip ? -r.yi : r.yi } : r));

test('a reversed label is named in a warning (it is still pooled separately: the sign cannot be guessed)', () => {
  for (const rev of ['B_vs_A', 'B vs A', 'b versus a', 'B v A', 'B_vs._A']) {
    const r = X.fit(relabel(1, rev, true), {});
    assert.equal(r.n_contrasts, 3, rev);
    assert.equal(r.contrasts.A_vs_B.k_rct, 2);
    assert.ok(r.warnings.some(w => w.includes('A_vs_B') && w.includes(rev) && /both directions/.test(w)), `${rev}: ${JSON.stringify(r.warnings)}`);
  }
});

test('labels that differ only in capitals, spaces or underscores are named in a warning', () => {
  for (const alt of ['a_vs_b', 'A vs B', 'A_vs_B ', 'A__vs__B', 'A_VS_B'].filter(a => a !== 'A_vs_B')) {
    const r = X.fit(relabel(1, alt, false), {});
    if (alt.trim() === 'A_vs_B' && r.n_contrasts === 2) continue;      // a label the engine already reads as the same
    assert.ok(r.warnings.some(w => w.includes('\u201cA_vs_B\u201d') && /capitals, spaces or underscores/.test(w)), `${alt}: ${JSON.stringify(r.warnings)}`);
  }
});

test('different comparisons are never merged or warned about, whatever characters their names hold', () => {
  const names = { A_vs_B: 'Drug A_vs_Drug AB', A_vs_C: 'Drug A_vs_Drug A:B[1]' };
  const r = X.fit(ROWS.map(x => ({ ...x, contrast: names[x.contrast] })), {}), base = X.fit(ROWS, {});
  assert.deepEqual(r.warnings, []); assert.deepEqual(base.warnings, []);
  assert.equal(r.n_contrasts, 2);
  for (const k of Object.keys(names)) for (const f of ['mu_anchor', 'mu_synthesis', 'se_synthesis', 'delta_obs', 'k_rct', 'k_ipd', 'k_obs']) assert.equal(r.contrasts[names[k]][f], base.contrasts[k][f], `${k} ${f}`);
  // prefix names, names differing by ":" versus "_", numerals, and object-property names stay apart
  const five = ['TNF_vs_P', 'TNFplus_vs_P', 'I_vs_II', 'I_vs_III', 'a:b_vs_c', 'a_b_vs_c', '__proto__', 'constructor', '1_vs_10', '1_vs_1'];
  const rr = X.fit(five.flatMap((c, i) => [{ contrast: c, yi: i, vi: 0.01, design: 'rct' }, { contrast: c, yi: i, vi: 0.01, design: 'rct' }]), {});
  assert.equal(rr.n_contrasts, five.length); assert.deepEqual(rr.warnings, []);
  five.forEach((c, i) => { assert.equal(rr.contrasts[c].k_rct, 2); assert.ok(Math.abs(rr.contrasts[c].mu_anchor - i) < 1e-12); });
});

test('row order, sign and unit: the synthesis is unchanged, mirrored and rescaled', () => {
  const base = X.fit(ROWS, {}), rev = X.fit(ROWS.slice().reverse(), {}), neg = X.fit(ROWS.map(r => ({ ...r, yi: -r.yi })), {}), big = X.fit(ROWS.map(r => ({ ...r, yi: r.yi * 1000, vi: r.vi * 1e6 })), {});
  for (const c of ['A_vs_B', 'A_vs_C']) {
    for (const f of ['mu_anchor', 'mu_synthesis', 'delta_obs']) {
      assert.ok(Math.abs(rev.contrasts[c][f] - base.contrasts[c][f]) < 1e-12, `${c} ${f} row order`);
      assert.ok(Math.abs(neg.contrasts[c][f] + base.contrasts[c][f]) < 1e-12, `${c} ${f} sign`);
      assert.ok(Math.abs(big.contrasts[c][f] / 1000 - base.contrasts[c][f]) < 1e-9, `${c} ${f} unit`);
    }
    assert.ok(Math.abs(rev.contrasts[c].se_synthesis - base.contrasts[c].se_synthesis) < 1e-12);
    assert.ok(Math.abs(neg.contrasts[c].se_synthesis - base.contrasts[c].se_synthesis) < 1e-12);
    assert.ok(Math.abs(big.contrasts[c].se_synthesis / 1000 - base.contrasts[c].se_synthesis) < 1e-9);
  }
  // an outside bias prior rescales with the unit too
  const p1 = X.fit(ROWS, { biasPrior: { obs: { mean: -0.2, sd: 0.1 } } }), p2 = X.fit(ROWS.map(r => ({ ...r, yi: r.yi * 1000, vi: r.vi * 1e6 })), { biasPrior: { obs: { mean: -200, sd: 100 } } });
  for (const c of ['A_vs_B', 'A_vs_C']) assert.ok(Math.abs(p2.contrasts[c].mu_synthesis / 1000 - p1.contrasts[c].mu_synthesis) < 1e-9, c);
});
