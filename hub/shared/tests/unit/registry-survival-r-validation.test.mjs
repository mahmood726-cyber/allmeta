// registry-survival: every survival statistic the page prints from pseudo-IPD, against the R reference
// (registry-survival-r-validation.R -> .json). node --test hub/shared/tests/unit/registry-survival-r-validation.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const ROOT = process.env.ALM_ROOT || path.resolve(here, '../../../..');
const RIPD = require(path.join(ROOT, 'shared/vendor/registry-ipd/engine.js'));
const FIX = JSON.parse(readFileSync(process.env.FIX || path.join(here, 'registry-survival-r-validation.json'), 'utf8'));
const E = RIPD._;
const TOL = 1e-10;
const worst = {};
function close(got, want, what, tol = TOL) {
  if (want == null) { assert.ok(got == null || !Number.isFinite(got), `${what}: R has no value, engine gave ${got}`); return; }
  assert.ok(Number.isFinite(got), `${what}: engine gave ${got}, R ${want}`);
  const d = Math.abs(got - want) / Math.max(1, Math.abs(want));
  const k = what.split(' ')[0]; worst[k] = Math.max(worst[k] || 0, d);
  assert.ok(d <= tol, `${what}: engine ${got} vs R ${want} (rel diff ${d.toExponential(2)})`);
}
const ipdOf = (a) => a.time.map((t, i) => ({ time: t, status: a.status[i] }));

for (const c of FIX.cases) {
  test(`registry-survival vs R: ${c.id}`, () => {
    for (const [nm, a] of [['exp', c.exp], ['ctl', c.ctl]]) {
      const ipd = ipdOf(a), km = E.kmFromIPD(ipd);
      assert.equal(km.length, a.km.t.length, `${nm} KM: number of distinct times`);
      km.forEach((s, i) => {
        close(s.t, a.km.t[i], `km.t ${nm}[${i}]`); close(s.S, a.km.S[i], `km.S ${nm}[${i}]`);
        assert.equal(s.nRisk, a.km.nRisk[i]); assert.equal(s.d, a.km.d[i]); assert.equal(s.c, a.km.c[i]);
      });
      close(E.medianFromKM(km), a.median, `median ${nm}`);
      close(E.medianFromKM(km, { interpolate: true }), a.median_interp, `median_interp ${nm}`);
      for (const r of a.rmst) close(E.rmst(km, r.tau), r.rmst, `rmst ${nm} tau=${r.tau}`);
      const cif = E.cifAalenJohansen(a.time.map((t, i) => ({ time: t, cause: a.cause[i] })));
      assert.equal(cif.length, a.aj.t.length);
      cif.forEach((s, i) => { close(s.cif1, a.aj.cif1[i], `aj.cif1 ${nm}[${i}]`); close(s.cif2, a.aj.cif2[i], `aj.cif2 ${nm}[${i}]`); close(s.S, a.aj.S[i], `aj.S ${nm}[${i}]`); });
      const nv = E.cifNaive1(a.time.map((t, i) => ({ time: t, cause: a.cause[i] })));
      nv.forEach((s, i) => close(s.cif1, a.naive1[i], `naive1 ${nm}[${i}]`));
    }
    const rows = ipdOf(c.exp).map(r => ({ ...r, x: 1 })).concat(ipdOf(c.ctl).map(r => ({ ...r, x: 0 })));
    const cx = E.coxLogHR(rows);
    if (c.cox.ok) { assert.ok(cx.converged && !cx.penalized, 'engine did not converge without a penalty where the R Newton fit did'); close(cx.beta, c.cox.beta, 'cox.beta'); }
    else assert.ok(cx.penalized || !cx.converged, `R finds no finite Cox estimate; engine reported an unpenalised converged beta ${cx.beta}`);
    assert.equal(cx.separated, c.cox.separated);
    for (const br of [c.breaks, undefined]) {
      const pcs = RIPD.piecewiseHR(ipdOf(c.exp), ipdOf(c.ctl), br);
      assert.equal(pcs.length, c.pieces.length, 'number of time windows');
      pcs.forEach((p, i) => { const w = c.pieces[i]; close(p.logHR, w.logHR, `pw.logHR [${i}]`); close(p.se, w.se, `pw.se [${i}]`); close(p.t_mid, w.t_mid, `pw.t_mid [${i}]`); assert.equal(p.d_exp, w.d_exp); assert.equal(p.d_ctl, w.d_ctl); });
      const fp = RIPD.fractionalPolyHR(pcs);
      if (c.fp == null) assert.equal(fp, null);
      else if (c.pieces.length > 2) {   // with two windows every power fits exactly (rss = 0), so the chosen power is arbitrary
        assert.equal(fp.power, c.fp.power, 'best FP power');
        close(fp.b0, c.fp.b0, 'fp.b0', 1e-7); close(fp.b1, c.fp.b1, 'fp.b1', 1e-7); close(fp.z_b1, c.fp.z_b1, 'fp.z', 1e-7); close(fp.rss, c.fp.rss, 'fp.rss', 1e-7);
      }
    }
  });
}
test('registry-survival vs metafor: fixed-effect pool of windowed log HRs', () => {
  for (const p of FIX.pool) {
    const per = p.case_index.map(i => FIX.cases[i].pieces.slice(0, 2));
    const got = RIPD.poolTimeVaryingHR(per);
    p.windows.forEach((w, i) => {
      close(got[i].hr, +Math.exp(w.logHR).toFixed(3), 'pool.hr', 1e-12);
      close(got[i].ci[0], +Math.exp(w.logHR - 1.96 * w.se).toFixed(3), 'pool.lo', 1e-12);
      close(got[i].ci[1], +Math.exp(w.logHR + 1.96 * w.se).toFixed(3), 'pool.hi', 1e-12);
    });
  }
});
// ---- reconstruction benchmark against IPDfromKM (registry-survival-recon-benchmark.R) ----
const BENCH = JSON.parse(readFileSync(process.env.BENCH || path.join(here, 'registry-survival-recon-benchmark.json'), 'utf8'));
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
function benchRegime(regime) {
  const e = { ev: [], rmst: [], sup: [] }, r = { ev: [], rmst: [], sup: [] };
  for (const c of BENCH.cases.filter(x => x.regime === regime)) {
    assert.equal(c.ipdfromkm.ok, 1, `IPDfromKM failed on arm ${c.id}`);
    const arm = { arm_id: 'a', role: 'experimental', N: c.N, total_events: c.total_events, follow_up_max: c.follow_up_max,
      km_points: c.t.map((t, i) => ({ t, S: c.S[i] })), nar_points: c.trisk.map((t, i) => ({ t, n: c.nrisk[i] })) };
    const rec = RIPD.reconstruct({ nct_id: 'bench' + c.id, arms: [arm] }, {});
    const ipd = rec.arms[0].ipd, km = E.kmFromIPD(ipd);
    assert.equal(ipd.length, c.N, `arm ${c.id}: reconstructed rows must equal N`);
    e.ev.push(Math.abs(ipd.filter(x => x.status === 1).length - c.total_events)); r.ev.push(Math.abs(c.ipdfromkm.events - c.total_events));
    e.rmst.push(Math.abs(E.rmst(km, c.tau) - c.truth.rmst) / c.truth.rmst); r.rmst.push(Math.abs(c.ipdfromkm.rmst - c.truth.rmst) / c.truth.rmst);
    e.sup.push(Math.max(...c.t.map((t, i) => Math.abs(E.evalKM(km, t) - c.S[i])))); r.sup.push(c.ipdfromkm.sup);
  }
  const out = {}; for (const k of ['ev', 'rmst', 'sup']) out[k] = { engine: mean(e[k]), ipdfromkm: mean(r[k]) };
  return out;
}
test('reconstruction from a coarse registry table: no further from the truth than IPDfromKM (mean over 30 simulated arms)', () => {
  const m = benchRegime('coarse'); console.log('coarse tables, mean error engine vs IPDfromKM:', JSON.stringify(m));
  assert.ok(m.ev.engine <= m.ev.ipdfromkm, 'event count');
  assert.ok(m.rmst.engine <= m.rmst.ipdfromkm, 'RMST');
  assert.ok(m.sup.engine <= m.sup.ipdfromkm, 'largest gap to the posted survival values');
});
test('reconstruction from a dense curve: RMST and event count no further from the truth than IPDfromKM (mean over 20 simulated arms)', () => {
  const m = benchRegime('dense'); console.log('dense curves, mean error engine vs IPDfromKM:', JSON.stringify(m));
  assert.ok(m.ev.engine <= m.ev.ipdfromkm, 'event count');
  assert.ok(m.rmst.engine <= m.rmst.ipdfromkm, 'RMST');
});
test('report worst differences', () => { console.log('max relative differences vs R:', JSON.stringify(worst)); });
