// HTA page, publication-bias panel: the Copas selection model against metasens::copas().
// Reference: hta-copas-r-validation.R -> hta-copas-r-validation.json (R 4.5.1, meta 8.3-0,
// metasens 1.5-3): 8 published data sets, the 8 studies of the HTA unit test, 12 simulated.
// AdvancedPublicationBias.copasModel used to be a selection-weighted mean with no selection
// likelihood; it now runs shared/copas-core.js (the engine of the Copas page).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const F = require(path.join(here, '../../../../HTA/src/engine/frontierMeta.js'));
const fx = JSON.parse(readFileSync(path.join(here, 'hta-copas-r-validation.json'), 'utf8'));
const pb = new F.AdvancedPublicationBias();
const run = c => pb.copasModel(c.y.map((y, i) => ({ effect: y, se: c.se[i] })));
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(a));
// Stage 5 of the engine starts from two points and keeps the better fit, because metasens' single start stops at a
// local point that depends on 1e-12 rounding. Where metasens stops short, the engine's four-parameter likelihood is
// better and its residual-selection-bias p-value smaller: the check is "never larger than metasens' (within 1e-6)",
// not equality. All estimates, SEs, intervals and counts are still compared for equality.
const pNoLarger = (R, app) => Math.max(0, (app - R) / Math.max(1, Math.abs(R)));
const results = fx.cases.map(c => ({ c, r: run(c) }));

test('fixture: 21 data sets, metasens 1.5-3, no R errors', () => {
    assert.equal(fx.cases.length, 21);
    assert.match(fx.versions.metasens, /^1\.5[.-]3$/);
    assert.ok(fx.cases.every(c => !c.copas.error));
});

test('random-effects start equals metagen() REML', () => {
    let worst = 0;
    for (const { c, r } of results) {
        assert.equal(r.refused, null, c.data);
        worst = Math.max(worst, rel(c.copas.TE_random, r.unadjustedEstimate.effect), rel(c.copas.seTE_random, r.unadjustedEstimate.se), rel(c.copas.tau, r.unadjustedEstimate.tau));
    }
    assert.ok(worst < 1e-12, `largest difference ${worst}`);
});

test('adjusted estimate, its SE, CI, tau, residual-selection p and unpublished count equal metasens', () => {
    let worst = 0, none = 0;
    for (const { c, r } of results) {
        const R = c.copas, a = r.adjustedEstimate;
        if (R.TE_adjust === null) {            // metasens: NA, residual selection bias at every point
            none++;
            assert.equal(a.available, false, c.data);
            assert.ok(Number.isNaN(a.effect), c.data);
            assert.match(r.interpretation, /No adjusted estimate/);
            continue;
        }
        assert.equal(a.available, true, c.data);
        worst = Math.max(worst, rel(R.TE_adjust, a.effect), rel(R.seTE_adjust, a.se), rel(R.lower_adjust, a.ci[0]), rel(R.upper_adjust, a.ci[1]),
            rel(R.tau_adjust, a.tau), pNoLarger(R.pval_rsb_adj, a.pValueResidualSelectionBias), rel(R.N_unpubl_adj, a.nUnpublished));
    }
    assert.equal(none, 2, 'egger2001 and the HTA unit-test data have no adjusted estimate in metasens');
    assert.ok(worst < 1e-6, `largest difference ${worst}`);    // 1.5e-7
});

test('every point of the orthogonal line equals metasens (estimate, SE, CI, p, unpublished)', () => {
    let worst = 0, worstP = 0, points = 0;
    for (const { c, r } of results) {
        const R = c.copas, line = r.sensitivityAnalysis;
        assert.equal(line.length, R.publprob.length, `${c.data}: number of points`);
        line.forEach((pt, i) => {
            points++;
            worst = Math.max(worst, rel(R.publprob[i], pt.publicationProbability), rel(R.TE_slope[i], pt.mu), rel(R.seTE_slope[i], pt.se),
                rel(R.lower_slope[i], pt.ci[0]), rel(R.upper_slope[i], pt.ci[1]), rel(R.N_unpubl[i], pt.nUnpublished));
            worstP = Math.max(worstP, pNoLarger(R.pval_rsb[i], pt.pValueResidualSelectionBias));
        });
    }
    assert.equal(points, 171);
    assert.ok(worst < 5e-6, `largest difference ${worst}`);    // 7.8e-7
    // The residual-selection-bias p-value alone gets 2e-5: the last hta_unit point is 0.0248330 here against 0.0248252
    // in metasens (7.9e-6) because metasens' optimiser stops a little short; only larger-than-R counts.
    assert.ok(worstP < 2e-5, `largest p-value difference ${worstP}`);
});

test('the 20 x 20 surface of estimates equals metasens', () => {
    let worst = 0;
    for (const { c, r } of results) {
        assert.equal(r.fit.TE_contour.length, 400);
        c.copas.TE_contour.forEach((v, i) => { worst = Math.max(worst, rel(v, r.fit.TE_contour[i])); });
    }
    assert.ok(worst < 2e-4, `largest difference ${worst}`);    // 3.7e-5 (one stalled L-BFGS-B fit in R)
});

test('the old selection-weighted mean is gone: with equal precision there is no estimate', () => {
    const same = [0.2, 0.4, 0.1, 0.5, 0.3].map(effect => ({ effect, se: 0.2 }));
    const r = pb.copasModel(same);
    assert.equal(r.refused, 'seTE.min==seTE.max');
    assert.match(r.message, /standard errors are equal/);
    assert.equal(r.adjustedEstimate, undefined);
    assert.equal(pb.copasModel(same.slice(0, 2)).refused, 'k<3');
    assert.equal(pb.copasModel([{ effect: 0.1, se: 0.1 }, { effect: NaN, se: 0.2 }, { effect: 0.3, se: 0.3 }]).refused, 'input');
    for (const gone of ['_copasLogLikelihood', '_copasSensitivityCurve', '_estimateSelectionWeights', '_adjustedEstimateAK', '_robustConfidenceInterval']) {
        assert.equal(typeof pb[gone], 'undefined', gone);
    }
});

test('Andrews-Kasy on the page: the engine method returns the fit of shared/andrews-kasy.js', () => {
    const AK = require(path.join(here, '../../../../shared/andrews-kasy.js'));
    const c = fx.cases.find(x => x.data === 'bangertdrowns2004');
    const data = c.y.map((y, i) => ({ effect: y, se: c.se[i] }));
    const sym = pb.andrewsKasy(data, { cutoffs: [0.05, 0.10] });
    const ref = AK.fit(c.y, c.se, { cutoffs: AK.cutoffsFromP([0.05, 0.10], true), symmetric: true });
    assert.equal(sym.adjustedEstimate, ref.mu);
    assert.equal(sym.adjustedSE, ref.se.mu);
    assert.deepEqual(sym.adjustedCI, ref.ci);
    assert.deepEqual(sym.relativePublicationProbabilities.map(p => p.label), ['|z| below 1.645', '|z| from 1.645 to below 1.96', '|z| at or above 1.96']);
    assert.equal(sym.relativePublicationProbabilities[2].reference, true);
    const asym = pb.andrewsKasy(data, { cutoffs: [0.05], symmetric: false });
    assert.deepEqual(asym.relativePublicationProbabilities.map(p => p.label), ['z below -1.96', 'z from -1.96 to below 0', 'z from 0 to below 1.96', 'z at or above 1.96']);
    // a cutoff that is not a probability is refused, not ignored
    for (const bad of [[0], [1], [5], [NaN], []]) {
        const r = pb.andrewsKasy(data, { cutoffs: bad });
        assert.equal(r.refused, true, JSON.stringify(bad)); assert.equal(r.adjustedEstimate, undefined);
    }
    // the old method reported the usual interval widened by a fixed factor
    assert.equal(sym.robustConfidenceInterval, undefined);
});
