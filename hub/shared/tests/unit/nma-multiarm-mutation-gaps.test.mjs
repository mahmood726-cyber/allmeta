// Gaps found by mutation-testing shared/nma-multiarm-v1.js: each test fails on at least one mutant
// that the existing NMA tests let through. Reference values are from R 4.6.0, netmeta 3.7.0:
//   d <- data.frame(studlab, treat1, treat2, TE, seTE)   # the rows below, TE = treat1 - treat2
//   n <- netmeta(TE, seTE, treat1, treat2, studlab, data = d, reference.group = "A",
//                method.tau = <m>, small.values = <sv>, method.random.ci = <ci>)
//   netrank(n, small.values = <sv>); decomp.design(n)
// REML/ML are pinned on a two-arm network only: the engine defaults to the full multi-arm
// likelihood and also supports netmeta's likelihood step via likelihood: 'netmeta'.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const N = require('../../../../shared/nma-multiarm-v1.js');

// [studlab, treat1, treat2, TE, seTE]; S5 is a three-arm study (arm variances .02/.03/.025)
const MULTI = [['S1', 'B', 'A', 0.30, 0.15], ['S2', 'C', 'A', 0.10, 0.20], ['S3', 'D', 'B', -0.25, 0.18], ['S4', 'C', 'B', -0.40, 0.22],
  ['S5', 'B', 'A', 0.5, 0.2236], ['S5', 'D', 'A', 0.2, 0.2121], ['S5', 'D', 'B', -0.3, 0.2345], ['S6', 'D', 'C', 0.35, 0.25], ['S7', 'B', 'A', 0.05, 0.12]];
const TWO = [['S1', 'B', 'A', 0.30, 0.15], ['S2', 'C', 'A', 0.10, 0.20], ['S3', 'D', 'B', -0.25, 0.18], ['S4', 'C', 'B', -0.40, 0.22],
  ['S6', 'D', 'C', 0.35, 0.25], ['S7', 'B', 'A', 0.05, 0.12], ['S8', 'D', 'A', 0.6, 0.2]];
// the engine's rows are est = t2 - t1
const rows = data => data.map(([study, a, b, est, se]) => ({ study, t1: b, t2: a, est, se }));
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test('fit: common and DL random effects with a three-arm study match netmeta', () => {
  const fe = N.fit(rows(MULTI), { ref: 'A' });
  assert.equal(fe.ok, true);
  assert.deepEqual(fe.nonref, ['B', 'C', 'D']);
  assert.equal(fe.tau2, 0);
  [0.2353702203, -0.0830900200, 0.0861259352].forEach((v, k) => close(fe.d[k], v, 1e-9, 'common d' + k));
  const re = N.fit(rows(MULTI), { ref: 'A', model: 're' });
  close(re.tau2, 0.0052217362, 1e-9, 'DL tau2');
  [0.2505999722, -0.0774200857, 0.0977920473].forEach((v, k) => close(re.d[k], v, 1e-9, 'random d' + k));
  [0.0911711269, 0.1461241367, 0.1411432019].forEach((v, k) => close(Math.sqrt(re.cov[k][k]), v, 1e-9, 'random se' + k));
  // "random" is accepted for "re", the method is case-insensitive, and an unknown method is refused
  close(N.fit(rows(MULTI), { ref: 'A', model: 'random', method: 'dl' }).tau2, 0.0052217362, 1e-9, 'alias');
  assert.match(N.fit(rows(MULTI), { model: 're', method: 'PM' }).error, /unknown tau2 method PM/);
});

test('fit: REML and ML tau2 on a two-arm network match netmeta', () => {
  const ref = { DL: [0.0354007762, 0.3017915668, -0.0041305330, 0.3205729090],
                REML: [0.0355600717, 0.3018936460, -0.0040833533, 0.3206526742],
                ML: [0.0111655921, 0.2758917373, -0.0160289644, 0.3005816549] };
  for (const m of Object.keys(ref)) {
    const f = N.fit(rows(TWO), { ref: 'A', model: 're', method: m });
    assert.equal(f.ok, true, m);
    close(f.tau2, ref[m][0], 1e-7, m + ' tau2');            // optimiser tolerance; R's own is ~1e-8
    for (let k = 0; k < 3; k++) close(f.d[k], ref[m][k + 1], 1e-6, m + ' d' + k);
  }
});

test('fit: REML and ML return tau2 = 0 when the likelihood peaks at the boundary', () => {
  // consistent two-arm studies with Q = 0: netmeta gives REML 3.8e-12, ML 4.4e-12 (its optimiser stops near 0)
  const data = [['S1', 'B', 'A', 0.2, 0.1], ['S2', 'B', 'A', 0.2, 0.2], ['S3', 'C', 'A', 0.1, 0.15], ['S4', 'C', 'B', -0.1, 0.2]];
  for (const m of ['REML', 'ML']) assert.equal(N.fit(rows(data), { ref: 'A', model: 're', method: m }).tau2, 0, m);
});

test('analyse: Q, I2 with its interval, league table, prediction interval and decomposition match netmeta', () => {
  const a = N.analyse(rows(MULTI));
  assert.deepEqual(a.treatments, ['A', 'B', 'C', 'D']);
  assert.equal(a.k, 7); assert.equal(a.m, 9); assert.equal(a.df, 5);
  close(a.Q, 5.7859814169, 1e-9, 'Q'); close(a.pvalQ, 0.3276040231, 1e-9, 'pval Q');
  close(a.tau2, 0.0052217362, 1e-9, 'tau2'); close(a.tau, Math.sqrt(0.0052217362), 1e-9, 'tau');
  close(a.I2, 0.1358423680, 1e-9, 'I2'); assert.equal(a.lowerI2, 0); close(a.upperI2, 0.7807168419, 1e-9, 'upper I2');
  const [A, B, C, D] = [0, 1, 2, 3];
  close(a.random.TE[B][A], 0.2505999722, 1e-9, 'random TE B-A');
  close(a.random.lower[B][A], 0.0719078471, 1e-9, 'random lower'); close(a.random.upper[B][A], 0.4292920972, 1e-9, 'random upper');
  close(a.random.pval[B][A], 0.0059836333, 1e-9, 'random p');
  close(a.random.TE[A][B], -0.2505999722, 1e-9, 'antisymmetric');
  close(a.common.TE[D][C], 0.1692159551, 1e-9, 'common TE D-C'); close(a.common.seTE[D][C], 0.1557514900, 1e-9, 'common se D-C');
  close(a.common.lower[D][C], -0.1360513559, 1e-9, 'common lower'); close(a.common.upper[D][C], 0.4744832661, 1e-9, 'common upper');
  close(a.common.pval[D][C], 0.2772806639, 1e-9, 'common p');
  assert.equal(a.common.TE[C][C], 0); assert.equal(a.common.seTE[C][C], 0); assert.equal(a.common.pval[C][C], null);
  close(a.predict.lower[B][A], -0.0484495317, 1e-9, 'predict lower'); close(a.predict.upper[B][A], 0.5496494761, 1e-9, 'predict upper');
  assert.equal(a.predict.lower[B][B], null);
  const dq = [[5.785981, 5, 0.3276040], [1.693767, 1, 0.1931051], [4.092214, 4, 0.3936698]]; // total, within, between designs
  dq.forEach(([q, df, p], r) => { close(a.decomp.Q[r], q, 1e-6, 'decomp Q' + r); assert.equal(a.decomp.df[r], df); close(a.decomp.pval[r], p, 1e-7, 'decomp p' + r); });
  assert.deepEqual(a.multiArmStudies, ['S5']);
  assert.equal(a.randomCi, 'classic'); assert.equal(a.smallValues, 'desirable');
});

test('analyse: P-scores for both directions, and t-distribution random-effects intervals', () => {
  const des = N.analyse(rows(MULTI));
  [0.6714416025, 0.0412543817, 0.8594961734, 0.4278078424].forEach((v, i) => close(des.pscore.common[i], v, 1e-9, 'common P-score ' + i));
  [0.6836418240, 0.0453478017, 0.8490246799, 0.4219856944].forEach((v, i) => close(des.pscore.random[i], v, 1e-9, 'random P-score ' + i));
  const und = N.analyse(rows(MULTI), { smallValues: 'undesirable' });
  assert.equal(und.smallValues, 'undesirable');
  [0.3285583975, 0.9587456183, 0.1405038266, 0.5721921576].forEach((v, i) => close(und.pscore.common[i], v, 1e-9, 'undesirable common ' + i));
  [0.3163581760, 0.9546521983, 0.1509753201, 0.5780143056].forEach((v, i) => close(und.pscore.random[i], v, 1e-9, 'undesirable random ' + i));
  const t = N.analyse(rows(MULTI), { randomCi: 't-dist' });
  assert.equal(t.randomCi, 't-dist');
  close(t.random.lower[1][0], 0.0162371296, 1e-9, 't lower'); close(t.random.upper[1][0], 0.4849628148, 1e-9, 't upper');
  close(t.random.pval[1][0], 0.0403736108, 1e-9, 't p');
  close(t.common.lower[3][2], -0.1360513559, 1e-9, 'common CI stays normal');
});

test('_dist helpers match R: pnorm/pt/qt/pchisq upper tails and meta:::isquared', () => {
  const D = N._dist, rel = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.abs(b), `${msg}: ${a} vs ${b}`);
  // pnorm(z, lower.tail = FALSE)
  [[0.5, 0.308537538726], [2.5, 0.00620966532578], [4, 3.16712418331e-05], [8, 6.22096057427e-16]].forEach(([z, p]) => rel(D.pnormUpper(z), p, 'pnorm ' + z));
  // pt(t, df, lower.tail = FALSE)
  [[0.7, 3, 0.267163499152], [2.1, 10, 0.0310386221011], [5, 2, 0.0188747756753]].forEach(([t, df, p]) => rel(D.ptUpper(t, df), p, `pt ${t} ${df}`));
  // qt(p, df, lower.tail = FALSE)
  [[0.025, 4, 2.7764451052], [0.1, 7, 1.41492392765], [0.005, 2, 9.92484320092], [0.001, 2, 22.3271247701]].forEach(([p, df, q]) => rel(D.qtUpper(p, df), q, `qt ${p} ${df}`));
  // pchisq(x, df, lower.tail = FALSE)
  [[3.2, 5, 0.669182902033], [12.5, 4, 0.0139957924877], [40, 20, 0.00499541230831]].forEach(([x, df, p]) => rel(D.pchisqUpper(x, df), p, `pchisq ${x} ${df}`));
  // meta:::isquared(Q, df, 0.95): TE, lower, upper (Q > k, Q <= k, k = 3, and k = 2 with no interval)
  const close9 = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1e-9, `${msg}: ${a} vs ${b}`);
  [[20, 5, 0.75, 0.433917828082, 0.889592000772], [3, 4, 0, 0, 0.79203573815], [2.5, 2, 0.2, 0, 0.916783948199]].forEach(([Q, df, i2, lo, hi]) => {
    const r = D.isquared(Q, df); close9(r.I2, i2, 'I2'); close9(r.lower, lo, 'lower'); close9(r.upper, hi, 'upper');
  });
  assert.deepEqual(D.isquared(1, 1), { I2: 0, lower: null, upper: null });
  assert.deepEqual(D.isquared(3, 0), { I2: null, lower: null, upper: null });
});

test('fit reports method only when one was requested for a random-effects fit; _decimalsOf', () => {
  assert.equal('method' in N.fit(rows(TWO), { model: 're' }), false);
  assert.equal(N.fit(rows(TWO), { model: 're', method: 'reml' }).method, 'REML');
  assert.equal('method' in N.fit(rows(TWO), { method: 'REML' }), false); // common-effect fit
  assert.equal(N._decimalsOf(0.15), 2); assert.equal(N._decimalsOf(-0.125), 3); assert.equal(N._decimalsOf(3), 0);
  assert.equal(N._decimalsOf(1.5e-7), 8); assert.equal(N._decimalsOf(2e21), 0); assert.equal(N._decimalsOf(NaN), null);
});

test('checkStudies (netmeta chkmultiarm): duplicated, incomplete and inconsistent multi-arm studies', () => {
  const s5 = (dbEst) => rows([['S', 'B', 'A', 0.5, 0.2236], ['S', 'D', 'A', 0.2, 0.2121], ['S', 'D', 'B', dbEst, 0.2345]]);
  assert.deepEqual(N.checkStudies(s5(-0.3)), []);  // D-B = (D-A) - (B-A) exactly
  // for three arms the least-squares residual of each contrast is (direct - indirect) / 3:
  // |-0.1 - (-0.3)| / 3 = 0.0667; the tolerance is 0.001, so a 0.004 gap (0.00133) is refused and 0.0005 is not
  assert.deepEqual(N.checkStudies(s5(-0.1)), ["study 'S' has inconsistent treatment effects (A-C differs from (A-B) + (B-C) by 0.0667)"]);
  assert.equal(N.checkStudies(s5(-0.304)).length, 1);
  assert.deepEqual(N.checkStudies(s5(-0.3005)), []);
  assert.deepEqual(N.checkStudies(rows([['S', 'B', 'A', 0.5, 0.2236], ['S', 'A', 'B', -0.5, 0.2236]])), ["study 'S' has a duplicated comparison"]);
  assert.deepEqual(N.checkStudies(rows([['S', 'B', 'A', 0.5, 0.2236], ['S', 'D', 'A', 0.2, 0.2121]])), ["study 'S' has an incomplete set of comparisons (2 of 3 for 3 arms)"]);
});

// Four-arm variance audit, checked against the closed form in the engine's own comment, worked here
// for m = 4: arm variance v_i = (sum_j s2_ij - T/3) / 2 (T = sum of all six s2); residual r_k = s2_k - v_i - v_j;
// rounding allowance of pair k = sum_l |(I - H)_kl| * b_l with b = 2*se*delta + delta^2, delta = 0.5*10^-d,
// and |(I - H)_kl| = 1/3 for l = k, 1/6 for the four pairs sharing one arm, 1/3 for the disjoint pair.
function handAudit(se, d) {
  const pairs = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]], s2 = se.map(x => x * x), T = s2.reduce((a, b) => a + b, 0);
  const v = [0, 1, 2, 3].map(i => (pairs.reduce((a, [p, q], k) => a + (p === i || q === i ? s2[k] : 0), 0) - T / 3) / 2);
  const delta = 0.5 * 10 ** -d, b = se.map(x => 2 * x * delta + delta * delta), maxV = Math.max(...s2);
  let worst = 0;
  pairs.forEach(([i, j], k) => {
    const r = s2[k] - v[i] - v[j];
    let allow = 1e-8 * maxV;
    pairs.forEach(([p, q], l) => { const shared = (p === i || p === j ? 1 : 0) + (q === i || q === j ? 1 : 0); allow += (l === k ? 1 / 3 : shared === 1 ? 1 / 6 : 1 / 3) * b[l]; });
    worst = Math.max(worst, Math.abs(r) / allow);
  });
  return worst;
}
const fourArm = (se, extra = {}) => {
  const lab = ['A', 'B', 'C', 'D'], pairs = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]], eff = [0, 0.2, 0.1, -0.1];
  return pairs.map(([i, j], k) => ({ study: 'M', t1: lab[i], t2: lab[j], est: +(eff[j] - eff[i]).toFixed(6), se: se[k], ...extra }));
};

test('auditStudies: a four-arm study with SEs rounded to 3 decimals is accepted, with the hand-computed worst ratio', () => {
  // arm variances .01/.02/.03/.04, contrast SEs sqrt(v_i + v_j) rounded to 3 decimals
  const se = [0.173, 0.2, 0.224, 0.224, 0.245, 0.265];
  const a = N.auditStudies(fourArm(se));
  assert.deepEqual(a.problems, []);
  assert.equal(a.varianceAudit.M.decimals, '3');                   // inferred: the largest count among the SEs
  close(a.varianceAudit.M.worstRatio, handAudit(se, 3), 1e-12, 'worst ratio');
  assert.ok(a.varianceAudit.M.worstRatio < 1); assert.equal(a.varianceAudit.M.refused, false);
  assert.equal(a.disclosures.length, 1); assert.equal(a.disclosures[0].changes.length, 6);
  assert.match(a.disclosures[0].message, /reported to 3 decimal place\(s\), inferred from the values/);
  // stating 2 decimals widens the allowance; stating 6 shrinks it so far that the study is refused
  close(N.auditStudies(fourArm(se), { seDecimals: 2 }).varianceAudit.M.worstRatio, handAudit(se, 2), 1e-12, 'stated 2');
  const six = N.auditStudies(fourArm(se, { seDecimals: 6 }));
  close(six.varianceAudit.M.worstRatio, handAudit(se, 6), 1e-9, 'stated 6');
  assert.equal(six.varianceAudit.M.refused, true);
  assert.match(six.problems[0], /^study 'M': supplied variances do not fit the independent-arm covariance model .* as stated\)/);
  // the refusal reaches fit()
  const net = rows([['P1', 'B', 'A', 0.2, 0.15], ['P2', 'C', 'B', 0.1, 0.2], ['P3', 'D', 'C', -0.1, 0.18]]).concat(fourArm(se, { seDecimals: 6 }));
  assert.equal(N.fit(net).ok, false);
  assert.equal(N.fit(net.map(r => r.study === 'M' ? { ...r, seDecimals: 3 } : r)).ok, true);
});

test('auditStudies: exact independent-arm variances give no disclosure; one SE 8% too large is refused', () => {
  const exact = [0.03, 0.04, 0.05, 0.05, 0.06, 0.07].map(Math.sqrt);
  const a = N.auditStudies(fourArm(exact));
  assert.deepEqual(a.problems, []); assert.deepEqual(a.disclosures, []);
  assert.ok(a.varianceAudit.M.worstRatio < 1e-6);
  const bumped = [0.173 * 1.08, 0.2, 0.224, 0.224, 0.245, 0.265];   // r_AB = (s2 change)/3 far above the 3-decimal allowance
  const b = N.auditStudies(fourArm(bumped), { seDecimals: 3 });
  close(b.varianceAudit.M.worstRatio, handAudit(bumped, 3), 1e-12, 'bumped ratio');
  assert.ok(b.varianceAudit.M.worstRatio > 1); assert.equal(b.problems.length, 1);
});

test('fit: a network with a four-arm study and rounded SEs matches netmeta (supplied SEs used as given)', () => {
  // R: P1 B-A 0.7 (0.15), P2 C-B -0.4 (0.2), P3 D-C 0.5 (0.18), plus the four-arm study M above
  // (effects 0, 0.2, 0.1, -0.1; SEs 0.173, 0.2, 0.224, 0.224, 0.245, 0.265); netmeta(..., reference.group = "A")
  const net = rows([['P1', 'B', 'A', 0.7, 0.15], ['P2', 'C', 'B', -0.4, 0.2], ['P3', 'D', 'C', 0.5, 0.18]])
    .concat(fourArm([0.173, 0.2, 0.224, 0.224, 0.245, 0.265]));
  const fe = N.fit(net, { ref: 'A' });
  [0.4746828706, 0.0224112141, 0.2894746732].forEach((v, k) => close(fe.d[k], v, 1e-9, 'common d' + k));
  [0.1088279081, 0.1442204742, 0.1709987726].forEach((v, k) => close(Math.sqrt(fe.cov[k][k]), v, 1e-9, 'common se' + k));
  close(fe.Q, 9.6475894858, 1e-8, 'Q'); assert.equal(fe.df, 3);
  const re = N.fit(net, { ref: 'A', model: 're' });
  close(re.tau2, 0.0811535749, 1e-9, 'tau2');
  [0.4550855102, 0.0394595667, 0.2356835399].forEach((v, k) => close(re.d[k], v, 1e-9, 'random d' + k));
  [0.2228657689, 0.2651200020, 0.2981274745].forEach((v, k) => close(Math.sqrt(re.cov[k][k]), v, 1e-9, 'random se' + k));
  assert.deepEqual(fe.multiArmStudies, ['M']); assert.equal(fe.varianceDisclosures.length, 1);
});

test('auditStudies: refusal message figures, three-arm studies not audited, a 1-decimal study accepted', () => {
  // all SEs 0.2 except A-B 0.216, 3 decimals: delta(s2_AB) = 0.006656 moves r_AB and r_CD by +delta/3 = 0.0022187;
  // C-D reconstructed = 0.04 - 0.0022187 = 0.0377813; allowance(C-D) = 1/3 b + 4/6 b + 1/3 b_AB + 1e-8 * 0.046656
  // with b = 2*0.2*0.0005 + 0.0005^2 = 0.00020025, b_AB = 0.00021625 -> 0.000272
  const r = N.auditStudies(fourArm([0.216, 0.2, 0.2, 0.2, 0.2, 0.2]), { seDecimals: 3 });
  assert.match(r.problems[0], /: supplied 0\.0400000, reconstructed 0\.0377813, discrepancy 0\.00222 exceeds the rounding allowance 0\.000272 for SEs reported to 3 decimal place\(s\), as stated\)/);
  // three arms: v_ij = v_i + v_j is exactly determined, so there is nothing to audit
  // Check for entries regardless of the map's prototype (main uses a null-prototype dictionary).
  assert.deepEqual(Object.keys(N.auditStudies(rows([['S', 'B', 'A', 0.5, 0.2236], ['S', 'D', 'A', 0.2, 0.2121], ['S', 'D', 'B', -0.3, 0.2345]])).varianceAudit), []);
  // SEs 0.2/0.2/0.3/0.3/0.3/0.3 (1 decimal): within rounding, and the contrast covariance against arm A,
  // [[.04, -.005, .02], [-.005, .04, .02], [.02, .02, .09]], has leading minors .04, .001575, .00010575 > 0
  const one = fourArm([0.2, 0.2, 0.3, 0.3, 0.3, 0.3]);
  const a = N.auditStudies(one);
  assert.deepEqual(a.problems, []); assert.equal(a.varianceAudit.M.decimals, '1'); assert.equal(a.disclosures.length, 1);
  close(a.varianceAudit.M.worstRatio, handAudit([0.2, 0.2, 0.3, 0.3, 0.3, 0.3], 1), 1e-12, '1-decimal ratio');
  assert.equal(N.fit(rows([['P1', 'B', 'A', 0.7, 0.15]]).concat(one)).ok, true);
});
