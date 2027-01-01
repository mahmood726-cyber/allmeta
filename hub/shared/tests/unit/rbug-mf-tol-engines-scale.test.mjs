// R-package bug bench, lane mf-tol: absolute-tolerance / scale-dependence class
// (metafor register rows M01, M02, M03, M11) across the engines that estimate tau^2
// iteratively or profile a likelihood. Each engine is run on (c*y, c^2*v) for
// c in {1e-6, 1e-4, 1e-3, 1e-2, 1, 1e2, 1e3, 1e5}; every numeric output must be the
// c = 1 output times a power of c (tau^2 and its limits by c^2, estimates and SEs by c,
// I^2, z, p unchanged). Inputs: the 13 BCG log risk ratios and 12 raw proportions
// (rbug-mf-tol-reference.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { equivariance } from './_rbug-mf-tol-equi.mjs';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const req = f => require(path.join(root, f));
globalThis.AlmMaCore = req('shared/ma-core.js');
globalThis.AlmHetCI = req('shared/heterogeneity-ci.js');
globalThis.AlmTail = req('shared/upper-tail.js');
const ref = JSON.parse(readFileSync(path.join(here, 'rbug-mf-tol-reference.json'), 'utf8'));
const ABLAT = [44, 55, 42, 52, 13, 44, 19, 13, 27, 42, 18, 33, 33];

function pin(name, build, opts = {}) {
    test(`${name} is scale-equivariant`, () => {
        for (const sn of opts.sets || ['bcg', 'prop']) {
            const d = ref[sn], k = d.yi.length;
            const ctx = c => {
                const Y = d.yi.map(y => y * c), V = d.vi.map(v => v * c * c), S = V.map(Math.sqrt);
                return { Y, V, S, X: ABLAT.slice(0, k), k,
                    st: Y.map((y, i) => ({ est: y, v: V[i], se: S[i], label: 's' + i })),
                    clustered: Y.map((y, i) => ({ cluster: 'c' + Math.floor(i / 2), y, v: V[i] })) };
            };
            // log-likelihoods and information criteria shift by a multiple of log c, and optimiser
            // diagnostics (score at the optimum, candidate counts) are rounding noise: not compared.
            const skip = new RegExp('score|optimizer|diagnostic|aic|bic|loglik|\\.ll|deviance' + (opts.skip ? '|' + opts.skip.source : ''), 'i');
            const r = equivariance(c => build(ctx(c)), { tol: opts.tol || 1e-9, skip });
            assert.ok(r.checked > 0, `${sn}: nothing was compared`);
            assert.deepEqual(r.bad.slice(0, 5), [], `${sn}: worst ${r.worst.toExponential(2)} at ${r.worstAt}`);
        }
    });
}

const core = globalThis.AlmMaCore;
for (const m of ['DL', 'PM', 'REML', 'ML', 'HE', 'HS', 'SJ', 'EB']) for (const hksj of [false, true]) {
    pin(`ma-core pool ${m}${hksj ? ' + HKSJ' : ''}`, x => core.pool(x.Y, x.V, { method: m, hksj }));
}
const tf = req('shared/trimfill.js');
for (const m of ['FE', 'DL', 'PM', 'REML']) pin(`trim-and-fill ${m}`, x => tf.trimAndFill(x.Y, x.V, { method: m }));
const ml = req('shared/multilevel-reml.js');
pin('multilevel REML (three-level)', x => ml.fit(x.clustered), { tol: 1e-6 });
const che = req('multilevel-ma/che-engine.js');
// Main now reports which directions clubSandwich's absolute cutoff would drop.
// That diagnostic intentionally changes with units; the fitted CR2 numbers must not.
// rbug-csa-che-clubsandwich-units-note.test.mjs separately pins the diagnostic.
for (const m of ['REML', 'ML']) pin(`multilevel CHE ${m}`, x => che.fit(x.clustered, { method: m }), { tol: 1e-6, skip: /clubSandwich/ });
const lik = req('multilevel-ma/likelihood-panel.js');
// pMixture switches between the chi-square and the 50:50 mixture reference on the sign of a
// likelihood-ratio statistic that is 0 up to rounding; it is not pinned here (see lane notes).
for (const m of ['REML', 'ML']) pin(`multilevel likelihood panel ${m} (profile limits)`, x => lik.fit(x.clustered, { method: m }), { tol: 1e-6, skip: /pMixture|rBound|grid|curve|profile\.\w+\.(pts|points)/i });
const mv = req('shared/multivariate-ma.js');
pin('multivariate engine, univariate fit', x => mv.fitUnivariate(x.Y, x.V), { tol: 1e-8 });
pin('multivariate engine, two outcomes', x => {
    const h = Math.floor(x.k / 2);
    return mv.fit(Array.from({ length: h }, (_, i) => ({ y: [x.Y[2 * i], x.Y[2 * i + 1]], S: [[x.V[2 * i], 0.5 * x.S[2 * i] * x.S[2 * i + 1]], [0.5 * x.S[2 * i] * x.S[2 * i + 1], x.V[2 * i + 1]]] })));
}, { tol: 1e-7 });
const ce = req('cumulative-subgroup/cumulative-estimators.js');
for (const m of ce.METHODS) for (const ci of ['classic', 'HK']) {
    if (m === 'EE' && ci === 'HK') continue;
    pin(`cumulative ${m} ${ci}`, x => ce.analyze(x.Y.map((y, i) => ({ yi: y, vi: x.V[i], label: 's' + i })), { method: m, ci }));
}
const fp = req('forest-plot/pooling-options.js');
for (const m of fp.METHODS) for (const ci of fp.CIS) pin(`forest pooling ${m} ${ci}`, x => fp.analyze(x.st, { method: m, ci }));
const tr = req('shared/transportability-v1.js');
pin('transportability', x => tr.transport({ studies: x.st.map((s, i) => ({ est: s.est, se: s.se, x: x.X[i] })), target: 30 }));
const mm = req('multiplicative-ma/re-options.js');
for (const m of mm.METHODS) pin(`multiplicative-ma pool ${m}`, x => mm.pool(x.Y, x.V, { method: m }));
const nm = req('shared/nma-multiarm-v1.js');
const T4 = ['A', 'B', 'C', 'D'];
const nrows = x => x.Y.map((y, i) => ({ study: 'S' + i, t1: T4[i % 3], t2: T4[(i % 3) + 1], est: y, se: x.S[i] }));
// REML / ML here use a golden-section search in log tau^2 that stops at about 1e-7 relative.
for (const m of ['DL', 'REML', 'ML']) pin(`network (multi-arm engine) random effects ${m}`, x => nm.fit(nrows(x), { ref: 'A', model: 're', method: m }), { tol: m === 'DL' ? 1e-9 : 5e-6 });
const mn = req('shared/multiplicative-nma.js');
pin('multiplicative network model', x => mn.fit(nrows(x).map(r => ({ trtA: r.t1, trtB: r.t2, yi: r.est, sei: r.se })), T4), { tol: 1e-8 });
const ep = req('meta-regression/estimator-panel.js');
for (const m of ep.METHODS) for (const t of ['z', 'knha']) {
    pin(`meta-regression estimator panel ${m} ${t}`, x => ep.fit({ yi: x.Y, vi: x.V, mods: x.X.map(v => [v]), names: ['ablat'], method: m, test: t }), { tol: 1e-8 });
}
const fa = req('meta-regression/factor-panel.js');
pin('meta-regression factor panel', x => fa.analyse({ yi: x.Y, vi: x.V, x: x.X, columns: [], method: 'REML', test: 'knha' }), { tol: 1e-8 });
