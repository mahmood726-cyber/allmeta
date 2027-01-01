// tsa page: every displayed number against R (fixture written by tsa-r-validation.R):
//   cumulative fixed-effect estimate / SE / Z / information  -> metafor cumul(rma(method = "FE"))
//   required information size                               -> base R; in participants -> RTSA 0.2.2 ris()$NF
//   Lan-DeMets O'Brien-Fleming boundary at the page's looks  -> independent exact recursion in R (both spending
//                                                              conventions); per-side also -> RTSA 0.2.2 boundaries()
//   TSA-adjusted CI                                          -> estimate -/+ boundary x SE (RTSA inference())
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage } from './helpers/page-vm.mjs';

const FIX = JSON.parse(readFileSync(new URL('./tsa-r-validation.json', import.meta.url), 'utf8'));
const val = x => (x === 'Inf' ? Infinity : x);
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const PAGES = new Map();                 // one page load per case, shared by the tests
function page(c) {
  if (!PAGES.has(c)) PAGES.set(c, load(c));
  return PAGES.get(c);
}
function load(c) {
  const state = { data: c.yi.map((y, i) => `S${i + 1}, ${y}, ${c.sei[i]}`).join('\n'), risMode: 'auto', delta: String(c.delta),
    alpha: String(c.alpha), power: String(c.power), risManual: '', diversity: String(c.D), title: c.set };
  return loadPage('tsa/index.html', { shared: ['shared/sequential-ma.js', 'shared/upper-tail.js'], pick: s => s.includes('__almTsaCompute'), storage: { 'tsa-v1': JSON.stringify(state) } });
}
const hook = c => page(c).ctx.__almTsaCompute({ alpha: c.alpha, power: c.power, delta: c.delta, D: c.D,
  studies: c.yi.map((y, i) => ({ label: 'S' + (i + 1), est: y, se: c.sei[i] })), tGrid: [] });

test('fixture: metafor 4.8 + RTSA 0.2.2, 11 data sets', () => {
  assert.equal(FIX.RTSA, '0.2.2'); assert.match(FIX.metafor, /^4\.8/);
  assert.ok(FIX.cases.length >= 100 && new Set(FIX.cases.map(c => c.set)).size === 11, String(FIX.cases.length));
});

test('cumulative fixed-effect estimate, SE, Z and information equal metafor cumul() (relative 1e-12)', () => {
  let worst = 0;
  for (const c of FIX.cases) {
    const cum = hook(c).cumulative;
    assert.equal(cum.length, c.yi.length);
    cum.forEach((r, i) => {
      for (const [got, want] of [[r.cumInfo, c.cumInfo[i]], [r.cumMu, c.cumMu[i]], [r.cumSE, c.cumSE[i]], [r.z, c.z[i]]]) {
        const d = rel(got, want); worst = Math.max(worst, d);
        assert.ok(d < 1e-12, `${c.set} study ${i + 1}: page ${got}, metafor ${want}`);
      }
    });
  }
  assert.ok(worst < 1e-12);
});

test('required information size equals R (relative 1e-13); as participants it equals RTSA ris() NF', () => {
  for (const c of FIX.cases) {
    const ris = hook(c).ris;
    assert.ok(rel(ris, c.ris) < 1e-13, `${c.set}: page ${ris}, R ${c.ris}`);
    // mean difference, SD 1.7 per arm, two equal arms: N = 4 sd^2 x information (RTSA's NF has no diversity factor)
    assert.equal(Math.ceil(4 * 1.7 * 1.7 * ris / c.D * (1 - 1e-15)), c['rtsa_NF_md_sd1.7'], `${c.set} delta ${c.delta}`);
  }
});

test('monitoring boundary at the page\'s looks: both conventions equal the exact R solution (1e-6); per-side equals RTSA where RTSA is accurate (1e-5)', () => {
  let nT = 0, nR = 0, wT = 0, wP = 0, wR = 0, wRx = 0, refused = [];
  for (const c of FIX.cases) {
    const p = page(c);
    for (const [conv, want, key] of [['total', c.b_total, 'T'], ['per-side', c.b_per_side, 'P']]) {
      let ob;
      try { ob = p.ctx.__almTsaCompute({ alpha: c.alpha, power: c.power, delta: c.delta, D: c.D, studies: [], tGrid: c.t, spendingConvention: conv }).ob; }
      catch (e) { refused.push(`${c.set} ${conv}: ${e.message}`); continue; }
      ob.forEach((b, i) => {
        const w = val(want[i]);
        if (w === null) return;
        if (!Number.isFinite(w)) { assert.ok(!Number.isFinite(b), `${c.set} look ${i + 1}: page ${b}, R Inf`); return; }
        const d = Math.abs(b - w); if (key === 'T') { wT = Math.max(wT, d); nT++; } else wP = Math.max(wP, d);
        assert.ok(d < 1e-6, `${c.set} ${conv} look ${i + 1} (t ${c.t[i]}): page ${b}, R ${w}`);
        // RTSA 0.2.2 is compared only where it is itself accurate: it writes 20 where its search finds no boundary
        // (early looks) and is then off by up to 0.16 at the following looks, and its fixed trapezoid grid is off by up
        // to 6e-4 when a look adds less than a fifth of the information so far. Elsewhere it is within 4e-6 of the
        // exact solution. (All of that is measured on this fixture: wRx below.)
        const rt = c.b_rtsa_per_side[i];
        if (key === 'P' && rt !== null && rt !== 20) {
          wRx = Math.max(wRx, Math.abs(rt - w));
          const regular = !c.b_rtsa_per_side.includes(20) && c.t.slice(0, i + 1).every((x, j) => j === 0 || (x - c.t[j - 1]) / x > 0.2);
          if (regular) { const dr = Math.abs(b - rt); wR = Math.max(wR, dr); nR++;
            assert.ok(dr < 1e-5, `${c.set} look ${i + 1}: page ${b}, RTSA ${rt}`); }
        }
      });
    }
  }
  console.log(`boundaries: ${nT} looks per convention; max |page - exact| total ${wT.toExponential(2)}, per-side ${wP.toExponential(2)}; ${nR} looks vs RTSA, max ${wR.toExponential(2)} (RTSA vs exact over all its looks: ${wRx.toExponential(2)}); refused: ${refused.length}`);
  assert.ok(nT >= 400 && nR >= 80, `${nT} ${nR}`);
  assert.deepEqual(refused, []);
});

test('rendered page: RIS, information, Z, pooled estimate, naive CI, boundary in force, crossing and TSA-adjusted CI', () => {
  let n = 0;
  for (const c of FIX.cases) {
    const st = page(c).ctx.__almTsaRState();
    assert.ok(st && st.page, `${c.set}: page rendered no result`);
    const k = c.yi.length, g = st.page;
    assert.equal(g.k, k);
    assert.ok(rel(g.ris, c.ris) < 1e-13 && rel(g.info, c.cumInfo[k - 1]) < 1e-12 && rel(g.pct, 100 * c.t[k - 1]) < 1e-12, c.set);
    assert.ok(rel(g.z, c.z[k - 1]) < 1e-12 && rel(g.mu, c.cumMu[k - 1]) < 1e-12, c.set);
    const sc = Math.abs(c.cumSE[k - 1]);
    assert.ok(Math.abs(g.lo - c.naive_lo) < 1e-12 * sc + 1e-15 * Math.abs(c.naive_lo) && Math.abs(g.hi - c.naive_hi) < 1e-12 * sc + 1e-15 * Math.abs(c.naive_hi), c.set + ' naive CI');
    if (c.t.slice(0, -1).some(t => t >= 1)) {
      assert.equal(g.bnd, null); assert.equal(g.crossed, null);
      assert.equal(g.tlo, null); assert.equal(g.thi, null);
      n++; continue; // Monitoring ended; the fixture's carried-forward boundary is not a new look.
    }
    assert.ok(Math.abs(g.bnd - c.bnd_now) < 1e-6, `${c.set}: boundary now ${g.bnd} vs ${c.bnd_now}`);
    assert.equal(g.crossed, Math.abs(c.z[k - 1]) > c.bnd_now, c.set + ' crossed');
    assert.ok(Math.abs(g.tlo - c.adj_lo) < 1.1e-6 * sc && Math.abs(g.thi - c.adj_hi) < 1.1e-6 * sc, c.set + ' TSA-adjusted CI');
    n++;
  }
  assert.equal(n, FIX.cases.length);
});
