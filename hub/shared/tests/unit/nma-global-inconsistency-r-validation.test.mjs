// nma-global-inconsistency (nma-global-inconsistency/index.html) against R. Fixture:
// nma-global-inconsistency-r-validation.json, written by nma-global-inconsistency-r-validation.R: 60 seeded networks of
// two-arm studies (3-6 treatments; stars with no loop, partly and fully connected; consistent and inconsistent;
// effects of order 1e-4, 1 and 1e7). Reference: base-R weighted least squares for the consistency and the full design
// model on every case, netmeta + decomp.design() on every 5th.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage, text } from './helpers/page-vm.mjs';

const FX = JSON.parse(readFileSync(new URL('./nma-global-inconsistency-r-validation.json', import.meta.url), 'utf8'));
const page = () => loadPage('nma-global-inconsistency/index.html', { pick: s => s.includes('function pchi(') });
const src = c => c.t1.map((a, i) => `${a},${c.t2[i]},${c.te[i]},${c.se[i]}`).join('\n');
const stats = { est: 0, Q: 0, tau2: 0, I2: 0, dQ: 0, p: 0, resid: 0, residFull: 0, netmeta: 0 };
const bump = (k, v) => { if (v > stats[k]) stats[k] = v; };
const rel = (a, b, floor) => Math.abs(a - b) / Math.max(Math.abs(b), floor);

test('nma-global-inconsistency fixture', () => {
  assert.equal(FX.cases.length, 60);
  assert.ok(FX.cases.filter(c => c.netmeta).length >= 12);
  assert.ok(FX.cases.some(c => c.dDf === 0) && FX.cases.some(c => c.p !== null && c.p < 0.01) && FX.cases.some(c => c.p > 0.5));
});

test('nma-global-inconsistency: Q, df, tau2, I2 of both models, the between-designs test and its p equal R', () => {
  const p = page();
  for (const c of FX.cases) {
    p.ctx.__almNgiLoad(src(c));
    const r = p.ctx._almLastNgi();
    assert.ok(r, `${c.id}: page refused: ${text(p.el('lr-result').innerHTML)}`);
    const s = c.scale;
    c.trts.forEach((t, i) => { const d = rel(r.estimates[t], c.est[i], s * 1e-2); bump('est', d); assert.ok(d < 1e-8, `${c.id} ${t}: ${r.estimates[t]} vs ${c.est[i]}`); });
    for (const m of ['cons', 'full']) {
      assert.equal(r[m].df, c[m].df, `${c.id} ${m} df`);
      const dq = rel(r[m].Q, c[m].Q, 1e-6), dt = rel(r[m].tau2, c[m].tau2, s * s * 1e-6), di = Math.abs(r[m].I2 - c[m].I2);
      bump('Q', dq); bump('tau2', dt); bump('I2', di);
      assert.ok(dq < 1e-8, `${c.id} ${m} Q ${r[m].Q} vs ${c[m].Q}`);
      assert.ok(dt < 1e-7, `${c.id} ${m} tau2 ${r[m].tau2} vs ${c[m].tau2}`);
      assert.ok(di < 1e-6, `${c.id} ${m} I2 ${r[m].I2} vs ${c[m].I2}`);
    }
    assert.equal(r.dDf, c.dDf, `${c.id} dDf`);
    const dd = rel(r.dQ, c.dQ, 1e-6); bump('dQ', dd);
    assert.ok(dd < 1e-7, `${c.id} dQ ${r.dQ} vs ${c.dQ}`);
    if (c.p === null) assert.ok(Number.isNaN(r.p), `${c.id}: p ${r.p} with no loop`);
    else { const dp = rel(r.p, c.p, 1e-300); bump('p', dp); assert.ok(dp < 1e-7, `${c.id} p ${r.p} vs pchisq ${c.p}`); }
    if (c.netmeta) {
      const N = c.netmeta;
      const d = Math.max(rel(r.cons.Q, N.Q_total, 1e-6), rel(r.full.Q, N.Q_within, 1e-6), rel(r.dQ, N.Q_between, 1e-6),
        N.p_between === null ? 0 : rel(r.p, N.p_between, 1e-300), rel(r.cons.tau2, N.tau2, s * s * 1e-6));
      bump('netmeta', d);
      assert.ok(d < 1e-6, `${c.id} vs netmeta decomp.design: ${JSON.stringify(r)} vs ${JSON.stringify(N)}`);
      assert.equal(r.cons.df, N.df_total); assert.equal(r.full.df, N.df_within); assert.equal(r.dDf, N.df_between);
    }
    // Per-design residual at full precision (the 5e-4 below is only the page printing 3 decimals): the page reports,
    // for each design, the inverse-variance-weighted mean of that design's observed contrasts minus the consistency
    // model's fitted contrast. Equal to R's sum(te/se^2)/sum(1/se^2) - mean(pred) per design to 1e-9 of the scale.
    assert.ok(Array.isArray(r.designResiduals) && r.designResiduals.length === c.designs.length, `${c.id}: designResiduals not exposed`);
    c.designs.forEach((g, i) => {
      const e = r.designResiduals.find(x => x.design === g);
      assert.ok(e, `${c.id}: design ${g} missing from designResiduals`);
      const d = Math.abs(e.res - c.resid[i]) / s; bump('residFull', d);
      assert.ok(d < 1e-9, `${c.id} ${g} residual ${e.res} vs R ${c.resid[i]}`);
    });
    if (s === 1) {   // per-design table: observed minus predicted, printed to 3 decimals
      const per = text(p.el('per-body').innerHTML);
      c.designs.forEach((g, i) => {
        // The page prints an untyped design as "A vs B" (either orientation of the pair); the fixture names it "AB".
        const k = c.t1.findIndex((a, j) => a + c.t2[j] === g || c.t2[j] + a === g);
        const shown = k < 0 ? g : `(?:${c.t1[k]} vs ${c.t2[k]}|${c.t2[k]} vs ${c.t1[k]})`;
        const m = per.match(new RegExp(shown + '\\s+(-?\\d+\\.\\d+)\\s+(-?\\d+\\.\\d+)\\s+(-?\\d+\\.\\d+)'));
        assert.ok(m, `${c.id}: design ${g} not in "${per}"`);
        const d = Math.abs(Number(m[3]) - c.resid[i]); bump('resid', d);
        assert.ok(d < 5.01e-4, `${c.id} ${g} residual ${m[3]} vs ${c.resid[i]}`);
      });
    }
  }
});

test('nma-global-inconsistency: largest differences (printed for the record)', () => {
  console.log('nma-global-inconsistency max differences vs R:', JSON.stringify(stats));
});

// Fault found by this comparison (the cases at scale 1e7): a connected network was refused as "Matrix singular"
// because pivots of X'WX (entries 1/SE^2) were compared with the fixed number 1e-12. Fails on main before the fix.
test('nma-global-inconsistency: a network with large standard errors is fitted, not refused as singular', () => {
  const p = page();
  const rows = [['A', 'B', -0.30, 0.10], ['A', 'B', -0.62, 0.08], ['A', 'C', -0.20, 0.12], ['B', 'C', 0.40, 0.11], ['B', 'C', 0.08, 0.13]];
  const at = s => { p.ctx.__almNgiLoad(rows.map(r => `${r[0]},${r[1]},${r[2] * s},${r[3] * s}`).join('\n')); return p.ctx._almLastNgi(); };
  const a = at(1), b = at(1e7);
  assert.ok(b, 'refused at scale 1e7: ' + text(p.el('lr-result').innerHTML));
  assert.ok(Math.abs(a.cons.Q - b.cons.Q) < 1e-8 && Math.abs(a.p - b.p) < 1e-10, `${a.cons.Q} ${b.cons.Q}; ${a.p} ${b.p}`);
  // and a network that really is disconnected is still refused
  p.ctx.__almNgiLoad('A,B,0.1,0.1\nA,B,0.2,0.1\nC,D,0.3,0.1\nC,D,0.1,0.2');
  assert.equal(p.ctx._almLastNgi(), null);
  assert.match(text(p.el('lr-result').innerHTML), /singular/i);
});
