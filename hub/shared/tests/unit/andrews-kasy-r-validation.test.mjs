// shared/andrews-kasy.js (the Andrews-Kasy model on the HTA page) against R.
// Reference: andrews-kasy-r-validation.R -> andrews-kasy-r-validation.json:
//   - the authors' own code (maxkasy/MetaStudiesApp, metastudies_estimation, normal model),
//     symmetric and asymmetric cutoffs, 172 cases (8 published data sets, the HTA unit-test data, 64 simulated);
//   - metafor::selmodel(type = "stepfun") and weightr::weightfunct for asymmetric cutoffs.
// The engine must reproduce R wherever R reaches the maximum, and must never be
// below R's likelihood. Where R does not reach the maximum, crashes, or reports
// a number that is not an estimate, the case is counted and pinned below.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const AK = require(path.join(here, '../../../../shared/andrews-kasy.js'));
const fx = JSON.parse(readFileSync(path.join(here, 'andrews-kasy-r-validation.json'), 'utf8'));
const fits = fx.cases.map(c => ({ c, r: AK.fit(c.y, c.se, { cutoffs: c.cutoffs, symmetric: c.symmetric }) }));
const params = r => [r.mu, r.tau, ...r.beta.slice(0, -1)];
const ses = r => [r.se.mu, r.se.tau, ...r.se.beta.slice(0, -1)];
const relTo1 = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(a));

test('the fixture is the one the R script writes', () => {
    assert.equal(fx.cases.length, 172);
    assert.equal(fx.versions.MetaStudiesApp, '34ef39aa1a1b6561c15cfbbe251280342ee9f83d');
    assert.match(fx.versions.R, /^R version 4\./);
});

test('estimates equal the authors\' code wherever it reaches the maximum (interior fits)', () => {
    let n = 0, worstPar = 0, worstLL = 0;
    for (const { c, r } of fits) {
        if (r.refused || c.ak.error || c.ak.logLik === null || r.boundary.length) continue;
        if (r.logLik - c.ak.logLik > 1e-6) continue;            // R stopped below the maximum: next test
        n++;
        worstLL = Math.max(worstLL, Math.abs(r.logLik - c.ak.logLik));
        params(r).forEach((v, i) => { worstPar = Math.max(worstPar, relTo1(c.ak.psi[i], v)); });
        assert.ok(r.converged, `${c.data} ${c.spec} converged`);
    }
    assert.equal(n, 104, 'interior cases compared');
    assert.ok(worstPar < 5e-5, `largest parameter difference ${worstPar}`);   // 9.0e-6; R stops at abs.tol 1e-8 in the objective
    assert.ok(worstLL < 1e-8, `largest log-likelihood difference ${worstLL}`);
});

test('the log-likelihood is never below any R reference, on any case', () => {
    for (const { c, r } of fits) {
        if (r.refused) continue;
        for (const [name, ref] of [['authors', c.ak], ['selmodel', c.selmodel], ['weightr', c.weightr]]) {
            if (!ref || ref.error || ref.logLik === null) continue;
            assert.ok(r.logLik >= ref.logLik - 1e-8, `${c.data} ${c.spec}: ${r.logLik} below ${name} ${ref.logLik}`);
        }
    }
});

test('robust standard errors equal the authors\' sandwich formula', () => {
    // Compared with the authors' RobustVariance() run with step 1e-4. Their default
    // step, 1e-6, leaves rounding error of about 1e-16 |logLik| / 1e-12 in each entry
    // of the information matrix; on these cases their default-step standard errors
    // are up to 9.7% away from the exact ones.
    let n = 0, worst4 = 0, worst6 = 0;
    for (const { c, r } of fits) {
        if (r.refused || c.ak.error || c.ak.logLik === null || r.boundary.length) continue;
        if (r.logLik - c.ak.logLik > 1e-6) continue;
        n++;
        ses(r).forEach((v, i) => {
            worst4 = Math.max(worst4, Math.abs(v - c.ak.se_step1e4[i]) / c.ak.se_step1e4[i]);
            worst6 = Math.max(worst6, Math.abs(v - c.ak.se[i]) / c.ak.se[i]);
        });
    }
    assert.equal(n, 104);
    assert.ok(worst4 < 5e-4, `largest difference from the step-1e-4 sandwich ${worst4}`);    // 1.4e-4
    assert.ok(worst6 > 0.05 && worst6 < 0.2, `default-step sandwich is off by ${worst6}`);   // 0.097
});

test('gradient and Hessian are exact: they match high-order numerical derivatives of the log-likelihood', () => {
    // Richardson-extrapolated central differences of the engine's own log-likelihood
    const pick = fits.filter(({ c, r }) => !r.refused && !r.boundary.length && ['bangertdrowns2004', 'sim_a', 'lehmann2018', 'hackshaw1998'].includes(c.data));
    assert.ok(pick.length >= 12);
    let worstG = 0, worstH = 0;
    for (const { c, r } of pick) {
        const opts = { cutoffs: c.cutoffs, symmetric: c.symmetric };
        // natural parameters of the engine: (mu, tau^2, beta...); move away from the optimum so the gradient is not 0
        const th = [r.mu + 0.03, r.tau2 * 1.2 + 0.002, ...r.beta.slice(0, -1).map(b => b * 1.15)];
        const at = t => AK.logLik(c.y, c.se, opts, t[0], Math.sqrt(t[1]), t.slice(2));
        const f = t => at(t).ll;
        const ev = at(th);
        const g = th.map((_, a) => ev.score.reduce((s, row) => s + row[a], 0));
        const d1 = (a, h) => { const p = th.slice(), m = th.slice(); p[a] += h; m[a] -= h; return (f(p) - f(m)) / (2 * h); };
        const grad = a => { const h = 1e-3 * Math.max(Math.abs(th[a]), 0.05); return (4 * d1(a, h / 2) - d1(a, h)) / 3; };
        const gAt = (t, a) => at(t).score.reduce((s, row) => s + row[a], 0);
        th.forEach((_, a) => {
            worstG = Math.max(worstG, Math.abs(grad(a) - g[a]) / Math.max(1, Math.abs(g[a])));
            th.forEach((__, b) => {
                const h = 1e-3 * Math.max(Math.abs(th[b]), 0.05);
                const dd = hh => { const p = th.slice(), m = th.slice(); p[b] += hh; m[b] -= hh; return (gAt(p, a) - gAt(m, a)) / (2 * hh); };
                const num = (4 * dd(h / 2) - dd(h)) / 3;
                worstH = Math.max(worstH, Math.abs(num - ev.H[a][b]) / Math.max(1, Math.abs(ev.H[a][b])));
            });
        });
    }
    assert.ok(worstG < 1e-8, `gradient ${worstG}`);
    assert.ok(worstH < 1e-7, `Hessian ${worstH}`);
});

test('asymmetric cutoffs: same model as metafor::selmodel(stepfun) and weightr', () => {
    let nSel = 0, nW = 0, worstMu = 0, worstSe = 0, worstDelta = 0, worstWmu = 0, selShort = 0, wShort = 0;
    for (const { c, r } of fits) {
        if (r.refused || !c.selmodel) continue;
        const s = c.selmodel, w = c.weightr;
        if (!s.error) {
            nSel++;
            if (r.logLik - s.logLik > 1e-6) selShort++;
            else if (!r.boundary.length && r.logLik - s.logLik < 1e-7) {
                worstMu = Math.max(worstMu, Math.abs(r.mu - s.mu));
                worstSe = Math.max(worstSe, Math.abs(r.seModel.mu - s.se) / s.se);
                // metafor's delta runs from the most significant interval down; ours from the least significant up
                const mine = r.beta.slice().reverse();
                s.delta.forEach((d, i) => { worstDelta = Math.max(worstDelta, relTo1(d, mine[i])); });
            }
        }
        if (!w.error) {
            nW++;
            if (r.logLik - w.logLik > 1e-6) wShort++;
            else if (!r.boundary.length) worstWmu = Math.max(worstWmu, Math.abs(r.mu - w.mu));
        }
    }
    // 24 and 23 since the negative-side fits (rbug-pb-a-ak-mirror.test.mjs): dat.bcg and egger2001 with asymmetric
    // cutoffs have no study with z >= 1.96 and were refused before; they are boundary fits, so only their
    // log-likelihood is compared (it is above R's, whose reference interval is the empty one).
    assert.equal(nSel, 24); assert.equal(nW, 23);
    assert.ok(worstMu < 5e-5, `mu vs selmodel ${worstMu}`);            // 9.2e-6
    assert.ok(worstSe < 2e-4, `model SE vs selmodel ${worstSe}`);      // 4.4e-5 (selmodel differentiates numerically)
    assert.ok(worstDelta < 5e-4, `delta vs selmodel ${worstDelta}`);
    assert.ok(worstWmu < 5e-4, `mu vs weightr ${worstWmu}`);           // 1.4e-4 (optim L-BFGS-B default tolerance)
    // R stopping below the maximum by more than 1e-6 in the log-likelihood
    assert.equal(selShort, 9, 'selmodel fits that stop short');        // 7 + the two negative-side fits
    assert.equal(wShort, 17, 'weightr fits that stop short');          // 16 + dat.bcg negative-side
});

test('where the authors\' code does not return the maximum-likelihood estimate', () => {
    let nanLik = 0, worstGap = 0, below = 0, divergent = 0, crashed = 0, mirrored = 0, mirroredGap = 0;
    for (const { c, r } of fits) {
        if (c.ak.error) { crashed++; assert.match(c.ak.error, /singular/); continue; }
        if (r.refused) { if (Math.max(...c.ak.psi.slice(2)) > 1e3) divergent++; continue; }
        if (r.mirrored) {
            // No study in the top cell, some in the bottom one: fitted with the bottom cell as the reference.
            // The authors' code keeps the empty top cell as the reference and returns publication
            // probabilities above 1000 for the others: a point on the way to this boundary maximum, so its
            // log-likelihood is never above the engine's and its mean is close to it.
            mirrored++;
            assert.ok(Math.max(...c.ak.psi.slice(2)) > 1e3, `${c.data}: R's probabilities diverge`);
            assert.ok(r.logLik >= c.ak.logLik - 1e-9, `${c.data}: ${r.logLik} vs R ${c.ak.logLik}`);
            assert.equal(r.cells[r.cells.length - 1].studies, 0);
            if (r.logLik - c.ak.logLik < 2e-4) mirroredGap = Math.max(mirroredGap, Math.abs(r.mu - c.ak.psi[0]));
            continue;
        }
        if (c.ak.logLik === null) {
            // R returns a point at which its own likelihood is NaN (pnorm differences that
            // cancel to 0) and no standard errors. The engine can evaluate the likelihood
            // there: it is far below the maximum.
            nanLik++;
            assert.ok(c.ak.se.every(v => v === null), 'R reports no standard error there');
            const atR = AK.logLik(c.y, c.se, { cutoffs: c.cutoffs, symmetric: c.symmetric }, c.ak.psi[0], c.ak.psi[1], c.ak.psi.slice(2)).ll;
            assert.ok(Number.isFinite(atR) && r.logLik - atR > 20, `${c.data} ${c.spec}: ${atR} vs ${r.logLik}`);
            worstGap = Math.max(worstGap, r.logLik - atR);
        } else if (r.logLik - c.ak.logLik > 1e-4) below++;
    }
    assert.equal(nanLik, 4, 'R returns a point where its own likelihood is not a number');
    assert.ok(worstGap > 100, `largest gap in log-likelihood ${worstGap}`);
    assert.equal(below, 0, 'R stops at a clearly lower likelihood');
    // 10 such cases in the fixture: 2 are still refused (every study in one cell);
    // 8 are now fitted from the negative side (a 9th negative-side fit, probe24, is where R stops with an error).
    assert.equal(divergent, 2, 'no study in the reference cell, refused: R returns publication probabilities above 1000');
    assert.equal(mirrored, 8, 'no study in the top cell: fitted with the bottom cell as the reference');
    assert.ok(mirroredGap < 2e-3, `mean vs the authors' code where its log-likelihood is within 2e-4 of the maximum: ${mirroredGap}`);
    assert.equal(crashed, 1, 'R stops with a singular-matrix error');
});

test('a likelihood that runs away from the data is not reported as the estimate', () => {
    // probe11, asymmetric: no study with z below 0. The likelihood keeps rising as mu -> -infinity;
    // the finite maximum is the one the authors' code also finds.
    const { c, r } = fits.find(f => f.c.data === 'probe11' && f.c.spec === 'asym');
    assert.equal(r.refused, false);
    assert.equal(r.unboundedDirection, true);
    assert.ok(Math.abs(r.mu - c.ak.psi[0]) < 1e-5 && Math.abs(r.logLik - c.ak.logLik) < 1e-8, `${r.mu} vs ${c.ak.psi[0]}`);
    assert.ok(r.mu > Math.min(...c.y) && r.mu < Math.max(...c.y));
    // far from the data the likelihood is still a finite number (the published one is NaN there)
    const far = AK.logLik(c.y, c.se, { cutoffs: c.cutoffs, symmetric: false }, -50, 3, [0, 0, 0.05]).ll;
    assert.ok(Number.isFinite(far), `log-likelihood at mu = -50: ${far}`);
    assert.equal(fits.filter(f => !f.r.refused && f.r.unboundedDirection).length, 1);
});

test('boundary estimates: no standard error for the parameter on the boundary', () => {
    let tau0 = 0, beta0 = 0;
    for (const { c, r } of fits) {
        if (r.refused) continue;
        if (r.boundary.includes('tau')) {
            tau0++;
            assert.equal(r.tau, 0); assert.ok(Number.isNaN(r.se.tau), `${c.data} ${c.spec}`);
            assert.ok(Number.isFinite(r.se.mu) && r.se.mu > 0);
        }
        r.cells.forEach(cell => {
            if (!cell.boundary) return;
            beta0++;
            assert.equal(cell.studies, 0); assert.equal(cell.beta, 0); assert.ok(Number.isNaN(cell.se));
        });
    }
    assert.ok(tau0 >= 5 && beta0 >= 20, `${tau0} tau, ${beta0} empty cells`);
});

test('refusals: no reference cell, nothing outside it, too few studies, bad input', () => {
    const y = [0.1, 0.2, 0.15, 0.05, 0.12, 0.3], se = [0.2, 0.25, 0.3, 0.2, 0.22, 0.35];
    assert.match(AK.fit(y, se, { cutoffs: [1.96] }).reason, /No study falls in the reference cell/);
    assert.match(AK.fit(y.map(v => v * 20), se, { cutoffs: [1.96] }).reason, /Every study falls in the reference cell/);
    assert.match(AK.fit(y.slice(0, 3), se.slice(0, 3), { cutoffs: [1.96] }).reason, /at least 4 studies/);
    assert.match(AK.fit(y, se.map((s, i) => (i ? s : 0)), { cutoffs: [1.96] }).reason, /standard error above 0/);
    assert.match(AK.fit(y, se, { cutoffs: [1.96, 1.645] }).reason, /strictly increasing/);
    assert.match(AK.fit(y, se, { cutoffs: [-1.96], symmetric: true }).reason, /above 0/);
    for (const bad of [AK.fit(y, se, { cutoffs: [1.96] }), AK.fit(y.slice(0, 3), se.slice(0, 3))]) {
        assert.equal(bad.refused, true); assert.equal(bad.mu, undefined);
    }
});

test('cutoffs from two-sided p-values follow the authors\' app', () => {
    const near = (a, b) => assert.ok(a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-12), `${a} vs ${b}`);
    near(AK.cutoffsFromP([0.05], true), [1.959963984540054]);
    near(AK.cutoffsFromP([0.05, 0.10], true), [1.6448536269514722, 1.959963984540054]);
    near(AK.cutoffsFromP([0.05], false), [-1.959963984540054, 0, 1.959963984540054]);
    near(AK.cutoffsFromP([0.10, 0.05], false), [-1.959963984540054, -1.6448536269514722, 0, 1.6448536269514722, 1.959963984540054]);
});

test('the likelihood-ratio test of no selection equals metafor\'s', () => {
    let worst = 0, n = 0;
    for (const { c, r } of fits) {
        if (r.refused || !c.selmodel || c.selmodel.error || r.boundary.length || r.logLik - c.selmodel.logLik > 1e-7) continue;
        n++;
        worst = Math.max(worst, Math.abs(r.lrt.statistic - c.selmodel.LRT), Math.abs(r.lrt.p - c.selmodel.LRTp));
    }
    assert.ok(n >= 8, `${n} cases`);
    assert.ok(worst < 1e-5, `largest difference ${worst}`);
});

test('a cell that holds no study still counts in the test of no selection, as in metafor', () => {
    // The hypothesis tested is "every relative publication probability is 1". An
    // estimate of 0 for a cell without studies is still an estimate of that cell's
    // probability, so the test has one degree of freedom per cell beside the
    // reference, whatever the estimates turn out to be (metafor::selmodel does the
    // same). With fewer degrees of freedom the p-value is too small: on
    // baskerville2012 (two empty cells) 0.029 where metafor has 0.191.
    let n = 0, worst = 0;
    for (const { c, r } of fits) {
        if (r.refused) continue;
        assert.equal(r.lrt.df, c.cutoffs.length, `${c.data} ${c.spec}: degrees of freedom`);
        if (!c.selmodel || c.selmodel.error || !r.cells.some(cell => cell.boundary)) continue;
        // metafor stops just short of a probability of exactly 0, so its statistic is a little lower
        if (Math.abs(r.lrt.statistic - c.selmodel.LRT) > 5e-3) continue;
        n++;
        worst = Math.max(worst, Math.abs(r.lrt.p - c.selmodel.LRTp));
    }
    assert.ok(n >= 6, `${n} cases`);
    assert.ok(worst < 1e-3, `largest difference in p ${worst}`);
});
