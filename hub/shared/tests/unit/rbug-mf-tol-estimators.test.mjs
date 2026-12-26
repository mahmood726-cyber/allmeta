// R-package bug bench, lane mf-tol: absolute-tolerance / scale-dependence class.
// Register rows metafor M01 (tau^2 CI root tolerance), M03 (PM/PMM convergence tolerance),
// M11 (iterated estimators, absolute threshold). Each engine is run on (c*y, c^2*v) for
// c from 1e-6 to 1e5 and compared, after dividing by c^2, with metafor fitted at
// control = list(tol = 1e-12, ...) (rbug-mf-tol-reference.R) and with the exact definitions:
// Paule-Mandel solves Q(tau^2) = k - 1, the Q-profile limits have tail areas 0.025 / 0.975.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const core = require(path.join(root, 'shared/ma-core.js'));
const het = require(path.join(root, 'shared/heterogeneity-ci.js'));
globalThis.AlmMaCore = core; globalThis.AlmHetCI = het;
const ciPanel = require(path.join(root, 'heterogeneity/tau2-ci-panel.js'));
globalThis.AlmTau2CI = ciPanel;
const morePanel = require(path.join(root, 'heterogeneity/tau2-more-panel.js'));
const ref = JSON.parse(readFileSync(path.join(here, 'rbug-mf-tol-reference.json'), 'utf8'));

const SCALES = [1e-6, 1e-4, 1e-3, 1e-2, 1, 1e2, 1e3, 1e5];
const SETS = Object.keys(ref); // bcg, prop (12 proportions), nearzero, k2, k3, tiny (one SE 1e-5)
const rel = (a, b) => (a === b ? 0 : Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300));
const scaled = (d, c) => ({ yi: d.yi.map(y => y * c), vi: d.vi.map(v => v * c * c) });
const genQ = (yi, vi, t2) => {
    let sw = 0, swy = 0; vi.forEach((v, i) => { sw += 1 / (v + t2); swy += yi[i] / (v + t2); });
    const mu = swy / sw; let Q = 0; vi.forEach((v, i) => { Q += (yi[i] - mu) ** 2 / (v + t2); }); return Q;
};

// The set with one variance of 1e-10 loses digits to cancellation in the closed-form
// estimators (in R as well); 1e-7 there, 1e-9 elsewhere.
const TOL = { tiny: 1e-7 };
for (const m of ['DL', 'PM', 'REML', 'ML', 'HE', 'HS', 'SJ']) {
    test(`ma-core tau2${m} equals converged metafor at every scale`, () => {
        for (const sn of SETS) {
            const d = ref[sn]; if (!d[m]) continue;
            const meanV = d.vi.reduce((a, b) => a + b, 0) / d.vi.length;
            for (const c of SCALES) {
                const { yi, vi } = scaled(d, c);
                const got = core['tau2' + m](yi, vi) / c / c, want = d[m].tau2;
                // a boundary estimate (metafor reports ~1e-16) is compared on the scale of the variances
                const diff = Math.abs(want) < 1e-12 * meanV ? Math.abs(got - want) / meanV : rel(got, want);
                assert.ok(diff < (TOL[sn] || 1e-9), `${sn} c=${c} ${m}: ${got} vs metafor ${want} (rel ${diff})`);
            }
        }
    });
}

test('ma-core Paule-Mandel satisfies Q(tau2) = k - 1 at every scale', () => {
    for (const sn of SETS) for (const c of SCALES) {
        const { yi, vi } = scaled(ref[sn], c); const t = core.tau2PM(yi, vi);
        if (t > 0) assert.ok(Math.abs(genQ(yi, vi, t) - (yi.length - 1)) < 1e-9, `${sn} c=${c}: Q - (k-1) = ${genQ(yi, vi, t) - (yi.length - 1)}`);
        else assert.ok(genQ(yi, vi, 0) <= yi.length - 1 + 1e-9, `${sn} c=${c}: tau2 = 0 although Q(0) > k - 1`);
    }
});

test('Q-profile limits: tail areas 0.025 / 0.975 and converged metafor limits at every scale', () => {
    for (const sn of SETS) {
        const d = ref[sn], want = d.REML.ci, k = d.yi.length;
        for (const c of SCALES) {
            const { yi, vi } = scaled(d, c);
            const q = het.qProfileCI(yi.map((y, i) => ({ est: y, v: vi[i] })));
            if (q.tau2Lo > 0) assert.ok(Math.abs(1 - het.chiSqCDF(genQ(yi, vi, q.tau2Lo), k - 1) - 0.025) < 1e-10, `${sn} c=${c} lower tail`);
            if (q.tau2Hi > 0) assert.ok(Math.abs(1 - het.chiSqCDF(genQ(yi, vi, q.tau2Hi), k - 1) - 0.975) < 1e-10, `${sn} c=${c} upper tail`);
            if (want.tau2[0] > 0) assert.ok(rel(q.tau2Lo / c / c, want.tau2[0]) < 1e-8, `${sn} c=${c} lower ${q.tau2Lo / c / c} vs ${want.tau2[0]}`);
            else assert.equal(q.tau2Lo, 0, `${sn} c=${c} lower should be 0`);
            if (want.tau2[1] < 99) assert.ok(rel(q.tau2Hi / c / c, want.tau2[1]) < 1e-8, `${sn} c=${c} upper ${q.tau2Hi / c / c} vs ${want.tau2[1]}`);
            if (want.tau2[1] < 99) assert.ok(Math.abs(q.I2Hi - want.I2[1]) < 1e-6, `${sn} c=${c} I2 upper ${q.I2Hi} vs ${want.I2[1]}`);
        }
    }
});

test('heterogeneity tau2 CI panel: profile-likelihood limits equal converged metafor at natural scale', () => {
    for (const sn of SETS) {
        const d = ref[sn];
        const rows = ciPanel.compute(d.yi.map((y, i) => ({ est: y, v: d.vi[i] })), { estimator: 'REML' }).rows;
        for (const m of ['REML', 'ML']) {
            const want = d[m].pl; if (!want) continue;
            const r = rows.find(x => x.method === 'PL-' + m); assert.ok(r, `PL-${m} row`);
            const scale = Math.max(want[1], d.vi.reduce((a, b) => a + b, 0) / d.vi.length);
            assert.ok(Math.abs(r.tau2Lo - want[0]) / scale < 1e-7, `${sn} PL-${m} lower ${r.tau2Lo} vs ${want[0]}`);
            assert.ok(Math.abs(r.tau2Hi - want[1]) / scale < 1e-7, `${sn} PL-${m} upper ${r.tau2Hi} vs ${want[1]}`);
        }
    }
});

// The panel copies metafor's search ceiling tau2.max = max(100, 10 * estimate) for the
// profile-likelihood, Biggerstaff-Jackson and Jackson rows and flags a limit beyond it,
// so those rows are pinned from c = 1e-6 to c = 1 (ceiling far above the limits);
// the Q-profile row has no ceiling and is pinned at all scales.
test('heterogeneity tau2 CI panel: every interval is scale-equivariant', () => {
    for (const sn of SETS) {
        const d = ref[sn]; const meanV = d.vi.reduce((a, b) => a + b, 0) / d.vi.length;
        const at = c => { const { yi, vi } = scaled(d, c); return ciPanel.compute(yi.map((y, i) => ({ est: y, v: vi[i] })), { estimator: 'REML' }).rows; };
        const base = at(1);
        for (const c of SCALES) {
            const rows = at(c);
            for (const b of base) {
                if (c > 1 && b.method !== 'QP') continue;
                const r = rows.find(x => x.method === b.method);
                for (const f of ['tau2Lo', 'tau2Hi']) {
                    if (b[f] == null || !Number.isFinite(b[f])) continue;
                    if (b[f] >= 100) continue; // at the ceiling already at c = 1 (flagged on the page)
                    const got = r[f] / c / c;
                    assert.ok(Math.abs(got - b[f]) / Math.max(Math.abs(b[f]), meanV) < (sn === 'tiny' ? 1e-7 : 1e-8), `${sn} c=${c} ${b.method} ${f}: ${got} vs ${b[f]}`);
                }
            }
        }
    }
});

test('heterogeneity extra estimators (HSk, PMM, GENQ, GENQM) are scale-equivariant', () => {
    for (const sn of SETS) {
        const d = ref[sn]; const meanV = d.vi.reduce((a, b) => a + b, 0) / d.vi.length;
        const at = c => { const { yi, vi } = scaled(d, c); return morePanel.compute(yi.map((y, i) => ({ est: y, v: vi[i] })), {}).rows; };
        const base = at(1);
        for (const c of SCALES) {
            const rows = at(c);
            for (const b of base) {
                if (b.method === 'DLIT' || b.method === 'SJIT') continue; // deliberate copies of rma()'s absolute stop rule, see the lane notes
                const r = rows.find(x => x.method === b.method);
                assert.equal(!!r.refused, !!b.refused, `${sn} c=${c} ${b.method} refusal`);
                if (b.refused) continue;
                assert.ok(Math.abs(r.tau2 / c / c - b.tau2) / Math.max(Math.abs(b.tau2), meanV) < 1e-9, `${sn} c=${c} ${b.method}: ${r.tau2 / c / c} vs ${b.tau2}`);
            }
        }
        for (const m of ['HSk', 'PMM']) if (d[m]) { const b = base.find(x => x.method === m); if (b && !b.refused) assert.ok(Math.abs(b.tau2 - d[m].tau2) / Math.max(d[m].tau2, meanV) < 1e-7, `${sn} ${m}: ${b.tau2} vs metafor ${d[m].tau2}`); }
    }
});
