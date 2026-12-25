// Pairwiseai: tau^2 estimators must not depend on the unit of the outcome.
// The empirical Bayes estimator solves Q(tau^2) = k - 1 by bisection, but its upper bracket
// stopped doubling at 1280, so any data set whose tau^2 is larger (an outcome on a scale of
// hundreds, e.g. a mean difference in mg/dL or grams) got a value that does not solve the equation.
// Same class as a fault seen in an R package (absolute limits in an iterative estimator).
// The builds a visitor can open are loaded whole and the page's own function is called.
// Reference: metafor rma(method = "EB") at control tol = 1e-12 (rbug-mf-tol-pairwiseai.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.PW_ROOT || path.resolve(HERE, '../../../../Pairwiseai');
const REF = JSON.parse(fs.readFileSync(path.join(HERE, 'rbug-mf-tol-pairwiseai.json'), 'utf8'));
const BUILDS = ['TruthCert-PairwisePro-v1.0-bundle.html', 'TruthCert-PairwisePro-v1.0-dist.html', 'TruthCert-PairwisePro-v1.0-min.html', 'app.js', 'app.min.js'];

function load(file) {
    const any = () => new Proxy(function () {}, {
        get: (t, k) => k === Symbol.toPrimitive ? () => '' : typeof k === 'symbol' ? undefined : k === 'length' ? 0 : k === 'then' ? undefined : any(),
        apply: () => any(), construct: () => any(), set: () => true, has: () => true,
    });
    const quiet = { log() {}, warn() {}, error() {}, info() {}, debug() {}, table() {}, group() {}, groupEnd() {} };
    const c = vm.createContext({
        console: quiet, Math, JSON, Date, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: () => 0,
        document: any(), localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        navigator: { userAgent: 'node' }, location: { href: '', search: '', hash: '', pathname: '/' }, performance: { now: () => Date.now() },
        matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }), addEventListener() {}, removeEventListener() {}, alert() {}, confirm: () => true,
        fetch: () => Promise.reject(new Error('offline')), URL, URLSearchParams, Blob: function () {},
    });
    c.window = c; c.self = c; c.globalThis = c;
    for (const f of ['upper-tail.js', 'ma-core.js', 'heterogeneity-ci.js']) vm.runInContext(fs.readFileSync(path.resolve(HERE, '../../../../shared', f), 'utf8'), c, { filename: f });
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const parts = file.endsWith('.html') ? [...text.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]) : [text];
    for (const s of parts) { try { vm.runInContext(s, c, { filename: file }); } catch (e) { /* a script that needs the real page; the estimators are plain functions */ } }
    return c;
}
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
const val = r => (typeof r === 'number' ? r : r.tau2);

for (const build of BUILDS) {
    const c = load(build);
    test(`Pairwiseai ${build}: empirical Bayes tau2 equals metafor at every scale of the outcome`, () => {
        assert.equal(typeof c.estimateTau2_EB, 'function', 'estimateTau2_EB is defined by the page');
        for (const sn of ['bcg', 'prop']) {
            const d = REF[sn];
            for (const s of [1e-2, 1, 10, 100, 1e3, 1e5]) {
                const got = val(c.estimateTau2_EB(d.yi.map(y => y * s), d.vi.map(v => v * s * s))) / s / s;
                assert.ok(rel(got, d.EB) < 1e-6, `${sn} x ${s}: tau2 ${got} after rescaling, metafor ${d.EB}`);
            }
        }
    });
}

// Open faults in the same builds, recorded for a decision (see the pull request text): these estimators
// use absolute search ranges or tolerances and are wrong when tau^2 is small in absolute terms,
// which includes raw proportions on their natural scale.
const live = load('TruthCert-PairwisePro-v1.0-bundle.html');
test('Pairwiseai bundle: "PL" tau2 estimator equals the ML estimate for raw proportions x 0.01', { todo: 'absolute search range in estimateTau2_ProfileLikelihood' }, () => {
    const d = REF.prop, s = 0.01;
    const got = val(live.estimateTau2_ProfileLikelihood(d.yi.map(y => y * s), d.vi.map(v => v * s * s))) / s / s;
    assert.ok(rel(got, d.ML) < 1e-3, `tau2 ${got}, metafor ML ${d.ML}`);
});
test('Pairwiseai bundle: profile-likelihood grid gives a positive tau2 and an interval for raw proportions', { todo: 'grid range has an absolute floor of 1 in profileLikelihood' }, () => {
    const d = REF.prop, r = live.profileLikelihood(d.yi, d.vi, 'tau2');
    const est = r.estimate ?? r.mle ?? r.tau2;
    assert.ok(est > 0, `estimate ${est}, metafor REML ${d.REML}`);
});
test('Pairwiseai bundle: profile-likelihood tau2 interval is the same after rescaling the outcome by 1e-4', { todo: 'absolute tolerance in profileLikelihoodTau2CI' }, () => {
    const d = REF.bcg, s = 1e-4;
    const a = live.profileLikelihoodTau2CI(d.yi, d.vi), b = live.profileLikelihoodTau2CI(d.yi.map(y => y * s), d.vi.map(v => v * s * s));
    const up = r => r.ci_hi ?? r.upper ?? (r.ci_profile && r.ci_profile.upper);
    assert.ok(rel(up(b) / s / s, up(a)) < 1e-3, `upper ${up(b) / s / s} after rescaling, ${up(a)} at natural scale`);
});
