// HTA/src/engine/editorialRevisions.js against R (metafor 4.8.0, meta 8.3.0).
// Reference: hta-editorial-r-validation.R -> hta-editorial-r-validation.json (36 datasets, k 2 to 30,
// effect scales 1e-3 / 1 / 1e3, 12 with REML tau2 = 0, one with ties, one nearly identical, one asymmetric).
// Run: node --test hub/shared/tests/unit/hta-editorial-r-validation.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadHTA, CORE, relDiff } from './_hta_load.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const AlmTail = createRequire(import.meta.url)(path.join(here, '../../../../shared/upper-tail.js'));
const H = loadHTA([...CORE, 'engine/evppi.js', 'engine/nma.js', 'engine/editorialRevisions.js'],
    ['HKSJMetaAnalysis', 'PublicationBiasTests', 'NumericalValidation'], { AlmTail });
const fx = JSON.parse(fs.readFileSync(path.join(here, 'hta-editorial-r-validation.json'), 'utf8'));
const TOL = 1e-9;
const worst = () => { const w = { v: 0, id: '' }; w.rec = (d, id) => { if (!(d <= w.v)) { w.v = d; w.id = id; } }; return w; };
const check = (w, what) => assert.ok(w.v <= TOL, `${what}: max difference ${w.v.toExponential(2)} at ${w.id}`);

test('fixture is from R with metafor', () => {
    assert.match(fx.r_version, /^R version 4/); assert.equal(fx.cases.length, 36);
});

test('Student t quantile equals qt()', () => {
    const h = new H.HKSJMetaAnalysis(), w = worst();
    fx.tq.df.forEach((df, i) => w.rec(relDiff(h._tQuantile(0.975, df), fx.tq.q975[i]), 'df=' + df));
    check(w, 't quantile');
});

for (const m of ['REML', 'DL']) {
    test(`HKSJMetaAnalysis ${m}: tau2, estimate, Hartung-Knapp SE (ad hoc), interval, prediction interval`, () => {
        const W = { tau2: worst(), b: worst(), se: worst(), ci: worst(), pi: worst(), seStd: worst() };
        for (const c of fx.cases) {
            const v = c.se.map(s => s * s), S = Math.max(...c.se), R = m === 'REML' ? c.reml : c.dl;
            const r = new H.HKSJMetaAnalysis({ method: m }).analyze(c.y, v);
            W.tau2.rec(Math.abs(r.tau2 - R.tau2) / (S * S), c.id);
            W.b.rec(Math.abs(r.effect - R.b) / S, c.id);
            W.se.rec(relDiff(r.se, R.se_adhoc), c.id);
            W.ci.rec(Math.max(Math.abs(r.ci[0] - R.ci_adhoc[0]), Math.abs(r.ci[1] - R.ci_adhoc[1])) / S, c.id);
            W.pi.rec(Math.max(Math.abs(r.predictionInterval.lower - R.pi[0]), Math.abs(r.predictionInterval.upper - R.pi[1])) / S, c.id);
            if (m === 'REML') W.seStd.rec(relDiff(r.seStandard, R.se_z), c.id);
        }
        for (const [k, w] of Object.entries(W)) check(w, `${m} ${k}`);
    });
}

test('HKSJMetaAnalysis: Q, its p-value and I2 equal metafor / meta', () => {
    const W = { Q: worst(), pQ: worst(), I2: worst() };
    for (const c of fx.cases) {
        const r = new H.HKSJMetaAnalysis().analyze(c.y, c.se.map(s => s * s));
        W.Q.rec(relDiff(r.Q, c.reml.Q), c.id); W.pQ.rec(relDiff(r.pQ, c.reml.pQ), c.id); W.I2.rec(Math.abs(r.I2 - c.I2), c.id);
    }
    for (const [k, w] of Object.entries(W)) check(w, k);
});

test('I2 interval equals meta::metagen (Higgins-Thompson), and is absent for k = 2', () => {
    const w = worst(); let n = 0;
    for (const c of fx.cases) {
        const r = new H.HKSJMetaAnalysis().analyze(c.y, c.se.map(s => s * s));
        if (c.I2ci[0] === null) { assert.equal(r.I2CI.lower, null, c.id); assert.equal(r.I2CI.upper, null, c.id); continue; }
        n++;
        w.rec(Math.max(Math.abs(r.I2CI.lower - c.I2ci[0]), Math.abs(r.I2CI.upper - c.I2ci[1])), c.id);
        assert.match(r.I2CI.method, /Higgins-Thompson/);
    }
    assert.ok(n >= 30);
    // percentage points; the normal quantile routine of this class is accurate to about 1e-9 relative
    assert.ok(w.v <= 1e-6, `I2 interval: max difference ${w.v.toExponential(2)} points at ${w.id}`);
});

test('Egger regression equals lm(y/se ~ 1/se)', () => {
    const W = { intercept: worst(), se: worst(), p: worst() };
    for (const c of fx.cases) {
        if (c.y.length < 3) continue;
        const e = new H.PublicationBiasTests().eggerTest(c.y, c.se);
        W.intercept.rec(Math.abs(e.intercept - c.egger.intercept) / Math.max(1, Math.abs(c.egger.intercept)), c.id);
        W.se.rec(relDiff(e.seIntercept, c.egger.se), c.id); W.p.rec(relDiff(e.pValue, c.egger.p), c.id);
    }
    for (const [k, w] of Object.entries(W)) check(w, 'Egger ' + k);
});

test('Begg rank test equals metafor::ranktest (tau and p, ties included)', () => {
    const W = { tau: worst(), p: worst() };
    for (const c of fx.cases) {
        if (c.y.length < 3) continue;
        const g = new H.PublicationBiasTests().beggTest(c.y, c.se);
        W.tau.rec(Math.abs(g.tau - c.rank.tau), c.id); W.p.rec(Math.abs(g.pValue - c.rank.p), c.id);
    }
    for (const [k, w] of Object.entries(W)) check(w, 'Begg ' + k);
});

test('trim and fill equals metafor::trimfill(rma(method = "DL"), estimator = "L0")', () => {
    const W = { k0: worst(), sek0: worst(), b: worst(), se: worst() }; let n = 0, filledCases = 0;
    for (const c of fx.cases) {
        if (c.y.length < 3) continue;
        const t = new H.PublicationBiasTests().trimAndFill(c.y, c.se.map(s => s * s));
        assert.equal(t.error, undefined, c.id);
        assert.equal(t.side, c.tf.side, `${c.id} side`);
        n++; if (c.tf.k0 > 0) filledCases++;
        W.k0.rec(Math.abs(t.nMissing - c.tf.k0), c.id);
        W.sek0.rec(relDiff(t.seMissing, c.tf.sek0), c.id);
        W.b.rec(Math.abs(t.adjustedEstimate.effect - c.tf.b) / Math.max(...c.se), c.id);
        W.se.rec(relDiff(t.adjustedEstimate.se, c.tf.se), c.id);
        assert.equal(t.filledStudies.length, c.tf.k0, c.id);
    }
    assert.ok(n >= 30 && filledCases >= 10);
    for (const [k, w] of Object.entries(W)) check(w, 'trim and fill ' + k);
});

test('trim and fill does not throw on any dataset, and on k = 2', () => {
    for (const c of fx.cases) assert.doesNotThrow(() => new H.PublicationBiasTests().trimAndFill(c.y, c.se.map(s => s * s)), c.id);
});

test('NumericalValidation: built-in checks pass, and its pinned five-study values are R\'s', () => {
    const nv = new H.NumericalValidation(); const rep = nv.runAllValidations();
    const failed = Array.from(nv.testResults).filter(t => !t.pass).map(t => t.test);
    assert.deepEqual(failed, []);
    const r = new H.HKSJMetaAnalysis({ method: 'DL' }).analyze([0.5, 0.3, 0.7, 0.4, 0.6], [0.04, 0.09, 0.06, 0.08, 0.05]);
    assert.ok(relDiff(r.effect, fx.five.dl.effect) < TOL); assert.ok(relDiff(r.seStandard, fx.five.dl.se) < TOL);
    assert.equal(r.tau2, fx.five.dl.tau2); assert.equal(fx.five.reml.tau2, 0);
    assert.ok(rep !== undefined);
});
