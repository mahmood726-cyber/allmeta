// gsdesign (shared/gsdesign.js) against R (fixture written by gsdesign-r-validation.R), two references:
//   package  gsDesign 4.0.0 itself: the package's own R code, run on an R transcription of its C kernel
//            (gsdesign-4.0.0-c-shim.R) because the repository's WebR cannot load compiled code. The page must give
//            the package's numbers, and refuse the designs the package refuses.
//   designs  an independent exact solution of the same designs (Armitage-McPherson-Rowe recursion with
//            Gauss-Legendre quadrature, bounds by uniroot, cross-checked against mvtnorm::pmvnorm). gsDesign's
//            defaults (Jennison-Turnbull grid r = 18, tolerance 1e-6) put the package - and so the page - a
//            measured distance from the exact design; the ceilings below pin that distance.
// plus conditional power (closed form) and the simulated operating characteristics (exact values by quadrature).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const G = require('../../../../shared/gsdesign.js');
const FIX = JSON.parse(readFileSync(new URL('./gsdesign-r-validation.json', import.meta.url), 'utf8'));
const val = x => (x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x);
const big = x => !Number.isFinite(x) || Math.abs(x) >= 20;       // the engine writes "no bound" as +/-20
const dmax = (a, b) => a.reduce((m, x, i) => { const y = val(b[i]); return big(x) && big(y) ? m : Math.max(m, Math.abs(x - y)); }, 0);

function run(d, extra) {
  return G.design({ testType: d.testType, alpha: d.alpha, beta: d.beta, timing: d.timing,
    sfu: { family: d.sfu.family, param: d.sfu.param }, sfl: { family: d.sfl.family, param: d.sfl.param }, ...extra });
}

test('reference self-check: the R recursion equals mvtnorm::pmvnorm (Miwa) to 1e-10', () => {
  assert.ok(FIX.pmvnorm_max_abs_diff < 1e-10, String(FIX.pmvnorm_max_abs_diff));
  assert.ok(FIX.designs.length >= 180, String(FIX.designs.length));
});

const TOL = {            // ceilings; measured maxima (207 designs): see the comment on each line
  1: { bound: 5e-6, info: 2e-5, prob: 5e-6 },     // 2.8e-6, 9.8e-6, 2.6e-6
  2: { bound: 1.5e-5, info: 2e-5, prob: 5e-6 },   // 6.9e-6, 8.6e-6, 1.6e-6
  3: { bound: 3e-4, info: 2e-4, prob: 7e-5 },     // 1.8e-4, 9.3e-5, 3.5e-5 (binding futility: nested 1e-6 iterations)
  4: { bound: 1.5e-5, info: 1e-5, prob: 3e-6 },   // 7.7e-6, 4.6e-6, 1.0e-6
};
for (const tt of [1, 2, 3, 4]) {
  test(`test.type ${tt}: bounds, information, crossing probabilities and expected information equal the exact design`, () => {
    const ds = FIX.designs.filter(d => d.testType === tt); let n = 0; const worst = { bound: 0, info: 0, prob: 0 };
    for (const d of ds) {
      let g; try { g = run(d); } catch (e) { assert.fail(`design ${d.id} (${d.timingName}, ${d.sfu.family} ${d.sfu.param}): engine refused: ${e.message}`); }
      const K = d.timing.length, t = TOL[tt];
      const eb = dmax(g.upper.bound, d.upper), el = g.lower ? dmax(g.lower.bound, d.lower) : 0;
      const ei = dmax(g.nI, d.nI);
      const ep = Math.max(dmax(g.upper.prob[0], d.up0), dmax(g.upper.prob[1], d.up1),
        g.lower ? dmax(g.lower.prob[0], d.lo0) : 0, g.lower ? dmax(g.lower.prob[1], d.lo1) : 0);
      const een = Math.max(Math.abs(g.en[0] - d.en0), Math.abs(g.en[1] - d.en1));
      worst.bound = Math.max(worst.bound, eb, el); worst.info = Math.max(worst.info, ei, een); worst.prob = Math.max(worst.prob, ep);
      const tag = `design ${d.id} type ${tt} ${d.timingName} sfu ${d.sfu.family}(${d.sfu.param}) sfl ${d.sfl.family}(${d.sfl.param}) alpha ${d.alpha} beta ${d.beta}`;
      assert.ok(eb <= t.bound && el <= t.bound, `${tag}: bound difference ${eb} / ${el}`);
      assert.ok(ei <= t.info && een <= t.info, `${tag}: information difference ${ei}, expected information ${een}`);
      assert.ok(ep <= t.prob, `${tag}: crossing probability difference ${ep}`);
      assert.ok(Math.abs(g.delta - d.delta) < 1e-12, tag);
      assert.equal(g.k, K); n++;
    }
    assert.ok(n >= 35, String(n));
    console.log(`type ${tt}: ${n} designs, max |bound| ${worst.bound.toExponential(2)}, information ${worst.info.toExponential(2)}, probability ${worst.prob.toExponential(2)}`);
  });
}

test('the distance to the exact design is the default grid and tolerance: tol 1e-8, r 40 brings types 1 and 4 within 1e-6', () => {
  // (type 2 always uses the defaults inside gsDesign's gsI(), and type 3 often cannot meet a tighter tolerance -
  //  gsDesign stops with "False positive rates not achieved" there, and so does the page)
  let n = 0, worst = 0;
  for (const d of FIX.designs.filter(d => d.id % 2 === 0 && d.timing.length <= 6 && (d.testType === 1 || d.testType === 4))) {
    const g = run(d, { tol: 1e-8, r: 40 });
    const e = Math.max(dmax(g.upper.bound, d.upper), g.lower ? dmax(g.lower.bound, d.lower) : 0, dmax(g.nI, d.nI));
    worst = Math.max(worst, e); n++;
    assert.ok(e < 1e-6, `design ${d.id}: ${e}`);
  }
  assert.ok(n >= 30, String(n));
  console.log(`tol 1e-8, r 40: ${n} designs, max difference ${worst.toExponential(2)}`);
});

test('gsDesign 4.0.0 itself: information, probabilities and expected information to 1e-11, bounds to 1e-8; same refusals', () => {
  assert.equal(FIX.gsDesign, '4.0.0');
  let n = 0, nErr = 0, nTail = 0, nLost = 0, nStart = 0; const w = { bound: 0, tail: 0, info: 0, prob: 0 };
  for (const d of FIX.package) {
    const tag = `package design ${d.id} type ${d.testType} ${d.timingName} sfu ${d.sfu.family}(${d.sfu.param}) sfl ${d.sfl.family}(${d.sfl.param}) alpha ${d.alpha} beta ${d.beta}`;
    let g = null, msg = null; try { g = run(d); } catch (e) { msg = e.message; }
    if (d.error) {
      // gsDesign 4.0.0 has no single-analysis design (the page gives the fixed design, checked against the exact reference)
      if (d.timing.length === 1) continue;
      // gsDesign searches the information from the fixed-design value upward; where the interim looks spend next to
      // nothing the answer is that value itself and gsDesign's uniroot stops on the rounding of its own starting point.
      // The page returns the design there: it must be the fixed design, with the stated power.
      if (g !== null && d.error === 'f() values at end points not of opposite sign' && d.testType <= 2) {
        const K = g.nI.length, pw = g.upper.prob[1].reduce((x, y) => x + y, 0);
        assert.ok(g.nI[K - 1] / (d.nFix || 1) >= 1 && g.nI[K - 1] / (d.nFix || 1) < 1 + 1e-6, `${tag}: information ${g.nI[K - 1]}`);
        assert.ok(Math.abs(pw - (1 - d.beta)) < 1e-6, `${tag}: power ${pw}`); nStart++; continue;
      }
      assert.ok(g === null, `${tag}: gsDesign stops with "${d.error}", the page returned a design`);
      assert.equal(msg, d.error, tag); nErr++; continue;
    }
    assert.ok(g !== null, `${tag}: gsDesign returns a design, the page refused: ${msg}`);
    const cmp = (got, want, spend) => got.forEach((x, k) => {
      const y = val(want[k]); if (big(x) && big(y)) return;
      // below about 1e-16 that expression is exactly 0 and gsDesign reports no bound at all; the page reports the bound
      if (spend && spend[k] < 2e-16 && !Number.isFinite(y)) { assert.ok(x > 8 && x < 20, `${tag} look ${k + 1}: ${x}`); nLost++; return; }
      const e = Math.abs(x - y);
      // gsDesign's sfLDOF evaluates 2 * (1 - pnorm(.)), which carries an absolute rounding error of about 2e-16; the
      // page uses the upper tail directly. In z that is 2e-16 / (spend x |z|): nothing for an ordinary look, 1e-5 where
      // the spend is 1e-12, and at a later look whatever the earlier one passed on. The page is the more accurate there
      // (its exact-reference tests above hold at those looks).
      const tiny = spend && spend[k] < 1e-8, allowed = tiny ? 1e-7 + 4e-16 / (spend[k] * Math.max(1, Math.abs(x))) : 1e-8;
      if (tiny) { w.tail = Math.max(w.tail, e); nTail++; } else w.bound = Math.max(w.bound, e);
      assert.ok(e < allowed, `${tag} look ${k + 1}: bound ${x} vs ${y} (allowed ${allowed})`);
    });
    cmp(g.upper.bound, d.upper, g.upper.spend);
    if (g.lower) cmp(g.lower.bound, d.lower, g.lower.spend);
    const ei = Math.max(dmax(g.nI, d.nI), Math.abs(g.en[0] - d.en0), Math.abs(g.en[1] - d.en1));
    const ep = Math.max(dmax(g.upper.prob[0], d.up0), dmax(g.upper.prob[1], d.up1), g.lower ? dmax(g.lower.prob[0], d.lo0) : 0, g.lower ? dmax(g.lower.prob[1], d.lo1) : 0);
    w.info = Math.max(w.info, ei); w.prob = Math.max(w.prob, ep);
    assert.ok(ei < 1e-11, `${tag}: information ${ei}`); assert.ok(ep < 1e-9, `${tag}: probability ${ep}`);
    assert.ok(Math.abs(g.delta - d.delta) < 1e-12, tag); n++;
  }
  console.log(`gsDesign ${FIX.gsDesign}: ${n} designs, max |bound| ${w.bound.toExponential(2)} (${nTail} looks with spend < 1e-8: ${w.tail.toExponential(2)}), information ${w.info.toExponential(2)}, probability ${w.prob.toExponential(2)}; ${nErr} designs refused by both, ${nStart} given as the fixed design where gsDesign stops; ${nLost} looks where gsDesign loses the bound`);
  assert.ok(n >= 380, String(n));
});

test('page wrapper boundaries(): displayed columns follow the exact design', () => {
  const fam = { LDOF: 'obf', LDPocock: 'pocock', Power: 'power', HSD: 'hsd' };
  let n = 0;
  for (const d of FIX.designs.filter(d => d.id % 5 === 0)) {
    const two = d.testType === 2;
    const rows = G.boundaries({ alpha: two ? 2 * d.alpha : d.alpha, beta: d.beta, infoFracs: d.timing, spend: fam[d.sfu.family], param: d.sfu.param,
      twoSided: two, futility: d.testType >= 3 ? 'betaspend' : 'none', futSpend: fam[d.sfl.family], futParam: d.sfl.param, binding: d.testType === 3 });
    const t = TOL[d.testType];
    rows.forEach((r, k) => {
      const u = val(d.upper[k]);
      if (!big(u)) assert.ok(Math.abs(r.z_eff - u) <= t.bound, `design ${d.id} look ${k + 1}`);
      if (d.testType >= 3 && !big(val(d.lower[k]))) assert.ok(Math.abs(r.z_fut - val(d.lower[k])) <= t.bound, `design ${d.id} look ${k + 1} futility`);
      assert.ok(Math.abs(r.probEffH1 - d.up1[k]) <= t.prob && Math.abs(r.probEffH0 - d.up0[k] * (two ? 2 : 1)) <= 2 * t.prob);
      assert.ok(Math.abs(r.infoRatio - d.nI[k]) <= t.info);
    });
    const last = rows[rows.length - 1];
    assert.ok(Math.abs(last.cumAlpha - (two ? 2 * d.alpha : d.alpha)) < 1e-12);
    n++;
  }
  assert.ok(n >= 30, String(n));
});

test('conditional power equals the B-value closed form in R (360 inputs)', () => {
  let worst = 0;
  for (const [z, t, zK, th, want] of FIX.condPower) {
    const got = G.conditionalPower(z, t, zK, th);
    const e = Math.abs(got - want) / Math.max(want, 1e-300); worst = Math.max(worst, Math.abs(got - want));
    assert.ok(Math.abs(got - want) < 1e-13 || e < 1e-9, `z ${z}, t ${t}, zK ${zK}, theta ${th}: ${got} vs ${want}`);
  }
  assert.equal(FIX.condPower.length, 360);
});

// Monte Carlo against exact probabilities: 5 standard errors + 1e-9, 200,000 seeded trials per setting.
const N = 200000, se = p => 5 * Math.sqrt(Math.max(p * (1 - p), 1e-12) / N) + 1e-9;
test('simulation without re-estimation: rejection / futility per stage and expected N equal the exact values (Monte Carlo bound)', () => {
  let n = 0;
  for (const s of FIX.sim.filter(s => s.kind === 'gs')) for (const method of ['inverseNormal', 'groupSequential']) {
    const dsg = { kMax: s.ir.length, informationRates: s.ir, criticalValues: s.cv, futilityBounds: s.fb.map(v => (v === null ? NaN : v)), method };
    const r = G.simulateMeans(dsg, { alternative: [s.alt], stDev: s.sd, plannedSubjects: s.planned, maxNumberOfIterations: N, seed: 4601 + n })[0];
    s.reject.forEach((p, k) => assert.ok(Math.abs(r.rejectPerStage[k] - p) <= se(p), `${s.name} alt ${s.alt} ${method} reject stage ${k + 1}: ${r.rejectPerStage[k]} vs ${p}`));
    s.futility.forEach((p, k) => assert.ok(Math.abs(r.futilityPerStage[k] - p) <= se(p), `${s.name} alt ${s.alt} ${method} futility stage ${k + 1}: ${r.futilityPerStage[k]} vs ${p}`));
    const sdN = r.sdNumberOfSubjects / Math.sqrt(N);
    assert.ok(Math.abs(r.expectedNumberOfSubjects - s.expectedN) <= 5 * sdN + 1e-9, `${s.name} alt ${s.alt} ${method} E[N]: ${r.expectedNumberOfSubjects} vs ${s.expectedN}`);
    n++;
  }
  assert.ok(n >= 30, String(n));
});

test('simulation with conditional-power sample-size re-estimation (two looks): exact by quadrature in R', () => {
  let n = 0;
  for (const s of FIX.sim.filter(s => s.kind === 'ssr')) {
    const dsg = { kMax: 2, informationRates: s.ir, criticalValues: s.cv, futilityBounds: s.fb.map(v => (v === null ? NaN : v)), method: s.method };
    const r = G.simulateMeans(dsg, { alternative: [s.alt], stDev: s.sd, plannedSubjects: [s.n1, s.n1 / s.ir[0]], conditionalPower: s.cp,
      minNumberOfSubjectsPerStage: [s.n1, s.minN2], maxNumberOfSubjectsPerStage: [s.n1, s.maxN2], thetaH1: s.thetaH1 === null ? NaN : s.thetaH1,
      maxNumberOfIterations: N, seed: 801 + n })[0];
    s.reject.forEach((p, k) => assert.ok(Math.abs(r.rejectPerStage[k] - p) <= se(p), `${s.name} alt ${s.alt} reject stage ${k + 1}: ${r.rejectPerStage[k]} vs ${p}`));
    assert.ok(Math.abs(r.futilityPerStage[0] - s.futility[0]) <= se(s.futility[0]), `${s.name} alt ${s.alt} futility`);
    const sdN = r.sdNumberOfSubjects / Math.sqrt(N);
    assert.ok(Math.abs(r.expectedNumberOfSubjects - s.expectedN) <= 5 * sdN + 1e-9, `${s.name} alt ${s.alt} E[N]: ${r.expectedNumberOfSubjects} vs ${s.expectedN}`);
    assert.ok(Math.abs(r.sampleSizes[1] - s.meanStage2N) <= 5 * sdN / Math.max(0.05, 1 - s.reject[0] - s.futility[0]) + 1e-9, `${s.name} alt ${s.alt} mean stage-2 n`);
    assert.ok(Math.abs(r.conditionalPowerAchieved[1] - s.cpAchieved) <= 0.01, `${s.name} alt ${s.alt} achieved conditional power: ${r.conditionalPowerAchieved[1]} vs ${s.cpAchieved}`);
    n++;
  }
  assert.ok(n >= 10, String(n));
});
