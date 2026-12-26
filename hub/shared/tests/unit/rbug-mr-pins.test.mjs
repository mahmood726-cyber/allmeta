// Pins: the HTA Mendelian randomisation engine against the fault classes of the MR package register
// (/r-package-bug-registers/mr_packages_register.md: MendelianRandomization 0.10.0, TwoSampleMR 0.7.16,
// MR-PRESSO 1.0). These are behaviours the engine already has on main; the tests keep them.
// R reference values (REF rows of mr_repro.R): MendelianRandomization 0.10.0 R code on R 4.5.1,
//   mr_ivw (default and fixed), mr_egger (normal and t-dist), mr_median(iterations = 20000),
//   weighted.median with first-order weights (bx / byse)^2 and with TwoSampleMR's second-order weights.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const F = createRequire(import.meta.url)(path.join(here, '../../../../HTA/src/engine/frontierMeta.js'));
const E = () => new F.MendelianRandomizationMA();
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a}, R ${b}`);

const bx = [-0.1228, 0.2294, 0.2656, -0.2875, 0.2347, 0.1644, -0.2629, 0.2616, 0.1918, 0.1642, 0.2681, 0.297, 0.0915, 0.0512];
const bxse = [0.0214, 0.013, 0.0239, 0.0218, 0.0266, 0.012, 0.0296, 0.0176, 0.0204, 0.0282, 0.026, 0.0119, 0.0168, 0.0116];
const by = [0.0168, 0.1192, 0.0111, -0.1303, 0.0874, 0.0565, -0.1003, 0.0935, 0.0814, 0.0641, 0.1052, 0.1246, 0.0421, 0.0212];
const byse = [0.0381, 0.0224, 0.0389, 0.0357, 0.0157, 0.0147, 0.0119, 0.0146, 0.0266, 0.0389, 0.0172, 0.0118, 0.0124, 0.0127];
const rows = (f = () => 1, sx = 1, sy = 1, y = by, se = byse) => bx.map((b, i) => ({
    betaExposure: f(i) * b * sx, seBetaExposure: bxse[i] * sx, betaOutcome: f(i) * y[i] * sy, seBetaOutcome: se[i] * sy }));

test('reference: IVW, MR-Egger (t on n - 2 df) and the weighted median agree with R on a data set with mixed allele coding', () => {
    const i = E().ivw(rows()), fe = E().ivw(rows(), { fixedEffects: true }), e = E().mrEgger(rows()), w = E().weightedMedian(rows());
    near(i.estimate, 0.388728748368494, 1e-12, 'IVW'); near(i.se, 0.020406508483464, 1e-12, 'IVW SE');
    near(i.pValue / 6.66460871445217e-81, 1, 1e-8, 'IVW p'); near(i.heterogeneity.Q, 12.1588619374134, 1e-10, 'Q');
    near(i.heterogeneity.pValue, 0.514662213282515, 1e-10, 'Q p'); near(fe.se, 0.020406508483464, 1e-12, 'fixed SE');
    near(e.causalEstimate.estimate, 0.390500076018857, 1e-11, 'Egger slope'); near(e.causalEstimate.se, 0.0523956454524844, 1e-11, 'Egger SE');
    near(e.pleiotropyTest.intercept, -0.000422367921416296, 1e-11, 'intercept'); near(e.pleiotropyTest.se, 0.0114935768544764, 1e-11, 'intercept SE');
    near(e.causalEstimate.ci95[0], 0.276339771488289, 1e-9, 'Egger lower (t)'); near(e.causalEstimate.ci95[1], 0.504660380549426, 1e-9, 'Egger upper (t)');
    near(e.causalEstimate.pValue / 7.7052385616394e-06, 1, 1e-8, 'Egger p (t)'); near(e.pleiotropyTest.pValue, 0.971290046471045, 1e-9, 'intercept p (t)');
    near(e.I2NOME, 0.977541422043012, 1e-10, 'I2_GX');
    near(w.estimate, 0.389575381081576, 1e-12, 'weighted median');
    assert.ok(Math.abs(Math.log(w.se / 0.0308465106618493)) < 0.1, `bootstrap SE ${w.se}, R (20000 draws) 0.0308465`);
});

test('WM-1: the weighted median uses the first-order weights of MendelianRandomization, not the second-order weights of TwoSampleMR', () => {
    const w = E().weightedMedian(rows(), { bootstrapIterations: 10 }).estimate;
    near(w, 0.389575381081576, 1e-12, 'first-order weights (bx / byse)^2');
    assert.ok(Math.abs(w - 0.39154289838551) > 1e-3, 'differs from the second-order-weight median 0.3915429 on this data');
    // the weights do not use the exposure standard errors at all
    near(E().weightedMedian(rows().map(d => ({ ...d, seBetaExposure: d.seBetaExposure * 3 })), { bootstrapIterations: 10 }).estimate, w, 1e-14, 'exposure SE x3');
});

test('MR-1 class: recoding alleles changes no estimate (all flipped, every second flipped, only negatives flipped)', () => {
    const base = { i: E().ivw(rows()), e: E().mrEgger(rows()), w: E().weightedMedian(rows(), { bootstrapIterations: 10 }), p: E().mrPresso(rows(), { nDistributions: 50 }) };
    for (const f of [() => -1, i => (i % 2 ? -1 : 1), i => Math.sign(bx[i])]) {
        const d = rows(f);
        const i = E().ivw(d), e = E().mrEgger(d), w = E().weightedMedian(d, { bootstrapIterations: 10 }), p = E().mrPresso(d, { nDistributions: 50 });
        near(i.estimate, base.i.estimate, 1e-13, 'IVW'); near(i.se, base.i.se, 1e-13, 'IVW SE'); near(i.heterogeneity.Q, base.i.heterogeneity.Q, 1e-11, 'Q');
        near(e.causalEstimate.estimate, base.e.causalEstimate.estimate, 1e-12, 'Egger slope'); near(e.pleiotropyTest.intercept, base.e.pleiotropyTest.intercept, 1e-12, 'Egger intercept');
        near(e.causalEstimate.se, base.e.causalEstimate.se, 1e-12, 'Egger SE'); near(e.I2NOME, base.e.I2NOME, 1e-12, 'I2_GX');
        near(w.estimate, base.w.estimate, 1e-13, 'weighted median');
        near(p.correctedEstimate.estimate, base.p.correctedEstimate.estimate, 1e-13, 'outlier-removed IVW'); near(p.globalTest.RSS, base.p.globalTest.RSS, 1e-11, 'global statistic');
    }
});

test('units: exposure or outcome in other units (1e-6 to 1e6) rescales the estimates and changes no p-value', () => {
    const i0 = E().ivw(rows()), e0 = E().mrEgger(rows()), w0 = E().weightedMedian(rows(), { bootstrapIterations: 200 });
    for (const [sx, sy] of [[1e-6, 1], [1e6, 1], [1, 1e-6], [1, 1e6], [1e3, 1e-3]]) {
        const d = rows(() => 1, sx, sy), k = sy / sx;
        const i = E().ivw(d), e = E().mrEgger(d), w = E().weightedMedian(d, { bootstrapIterations: 200 });
        near(i.estimate / k, i0.estimate, 1e-11, 'IVW'); near(i.se / k, i0.se, 1e-11, 'IVW SE'); near(i.pValue / i0.pValue, 1, 1e-8, 'IVW p');
        near(e.causalEstimate.estimate / k, e0.causalEstimate.estimate, 1e-10, 'Egger slope'); near(e.pleiotropyTest.intercept / sy, e0.pleiotropyTest.intercept, 1e-10, 'intercept');
        near(e.causalEstimate.pValue / e0.causalEstimate.pValue, 1, 1e-8, 'Egger p'); near(e.pleiotropyTest.pValue, e0.pleiotropyTest.pValue, 1e-9, 'intercept p');
        assert.equal(e.pleiotropyTest.interpretation, e0.pleiotropyTest.interpretation);
        near(w.estimate / k, w0.estimate, 1e-11, 'weighted median'); near(w.se / k, w0.se, 1e-9, 'weighted median SE (same random stream)');
    }
});

test('MR-10 class: a very large test statistic gives a small p-value, not exactly 0', () => {
    // R: by2 = round(1.2 * bx, 4) + c(.0004, -.0004), byse / 20. mr_egger reports p = 0 (z = 460.86, 2 * (1 - pnorm(z)));
    // 2 * pt(-460.855695831464, 12) = 7.33640468939631e-27.
    const by2 = [-0.147, 0.2749, 0.3191, -0.3454, 0.282, 0.1969, -0.3151, 0.3135, 0.2306, 0.1966, 0.3221, 0.356, 0.1102, 0.061];
    const e = E().mrEgger(rows(() => 1, 1, 1, by2, byse.map(s => s / 20)));
    near(e.causalEstimate.estimate / e.causalEstimate.se, 460.855695831464, 1e-9, 'z');
    near(e.causalEstimate.pValue / 7.33640468939631e-27, 1, 1e-7, 'p');
    // normal tails used by IVW and the weighted median: 2 * pnorm(-z) at z = 9 and 20 (R: 2.257177e-19, 5.507248e-89)
    const one = z => [{ betaExposure: 1, seBetaExposure: 0.1, betaOutcome: z, seBetaOutcome: 1 }];
    for (const [z, p] of [[9, 2.257176811907681e-19], [20, 5.507248237212467e-89]]) {
        near(E().ivw(one(z), { fixedEffects: true }).pValue / p, 1, 1e-6, `IVW p at z = ${z}`);
    }
    const p37 = E().ivw(one(37), { fixedEffects: true }).pValue; // still representable: about 1e-299
    assert.ok(p37 > 0 && p37 < 1e-290, `IVW p at z = 37: ${p37}`);
});

test('MR-9 and TS-8 class: each interval and its p-value use the same reference distribution', () => {
    const i = E().ivw(rows()), e = E().mrEgger(rows()), w = E().weightedMedian(rows(), { bootstrapIterations: 100 });
    const z = 1.959963984540054, t12 = 2.178812829663418; // qnorm(.975), qt(.975, 12)
    near((i.ci95[1] - i.ci95[0]) / 2 / i.se, z, 1e-8, 'IVW normal interval');
    near((w.ci95[1] - w.ci95[0]) / 2 / w.se, z, 1e-8, 'weighted median normal interval');
    near((e.causalEstimate.ci95[1] - e.causalEstimate.ci95[0]) / 2 / e.causalEstimate.se, t12, 1e-8, 'Egger t interval, n - 2 df');
    near((e.pleiotropyTest.ci95[1] - e.pleiotropyTest.ci95[0]) / 2 / e.pleiotropyTest.se, t12, 1e-8, 'intercept t interval, n - 2 df');
    // a slope whose interval just excludes 0 has p just under 0.05, and the reverse
    for (const [tstat, below] of [[t12 * 1.0001, true], [t12 * 0.9999, false]]) {
        const d = rows(); const s = E().mrEgger(d).causalEstimate;
        const shift = s.estimate - tstat * s.se; // move the slope so that slope / se = tstat
        const d2 = d.map(r => ({ ...r, betaOutcome: r.betaOutcome - shift * r.betaExposure }));
        const s2 = E().mrEgger(d2).causalEstimate;
        assert.equal(s2.pValue < 0.05, below); assert.equal(s2.ci95[0] > 0, below);
    }
});

test('PR-2 class: the IVW standard error is never below the fixed-effect value when the data are under-dispersed', () => {
    const tight = rows().map(d => ({ ...d, betaOutcome: 0.39 * d.betaExposure + (d.betaOutcome - 0.39 * d.betaExposure) * 0.05 }));
    const re = E().ivw(tight), fe = E().ivw(tight, { fixedEffects: true }), p = E().mrPresso(tight, { nDistributions: 50 });
    assert.ok(re.heterogeneity.Q / re.heterogeneity.df < 0.1);
    assert.equal(re.se, fe.se);
    assert.equal(p.originalEstimate.se, fe.se); assert.equal(p.correctedEstimate.se, fe.se);
    const e = E().mrEgger(tight); // Egger: residual scale floored at 1 too
    const w = tight.map(d => 1 / d.seBetaOutcome ** 2), x = tight.map(d => Math.abs(d.betaExposure));
    const sw = w.reduce((a, b) => a + b), swx = w.reduce((a, b, i) => a + b * x[i], 0), swx2 = w.reduce((a, b, i) => a + b * x[i] * x[i], 0);
    near(e.causalEstimate.se, Math.sqrt(1 / (swx2 - swx * swx / sw)), 1e-12, 'Egger SE at scale 1');
});

test('the outlier-removed IVW is labelled as simplified, not as MR-PRESSO (PR-1 does not apply: it has no per-variant empirical p-value)', () => {
    const src = readFileSync(path.join(here, '../../../../HTA/src/ui/methodLabels.js'), 'utf8');
    assert.match(src, /Simplified: not MR-PRESSO/); assert.match(src, /no per-variant outlier test and no distortion-test p-value/);
    const r = E().mrPresso(rows(), { nDistributions: 50 });
    assert.ok(r.outlierTest.outlierIndices.length <= 1, 'at most one variant is removed');
});

test('weighted median p-value is the two-sided normal p of its own estimate and SE', () => {
    const w = E().weightedMedian(rows()), z = Math.abs(w.estimate / w.se);
    assert.ok(w.pValue > 0 && w.pValue < 1e-10, `p ${w.pValue}`);
    near(Math.log(w.pValue) / Math.log(2 * Math.exp(-z * z / 2) / (z * Math.sqrt(2 * Math.PI))), 1, 1e-3, 'log p against the normal tail');
});

test('the outlier step removes exactly the one planted outlier', () => {
    const d = rows(); d[4] = { ...d[4], betaOutcome: d[4].betaOutcome + 0.2 };
    assert.deepEqual(E().mrPresso(d, { nDistributions: 200 }).outlierTest.outlierIndices, [4]);
});
