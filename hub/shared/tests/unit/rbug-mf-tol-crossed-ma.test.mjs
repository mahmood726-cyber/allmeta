// shared/crossed-ma.js: variance components and their profile-likelihood limits must not depend on
// the unit of the outcome. The engine used absolute constants (start floor 1e-8, root tolerance
// floor 1e-3, search start 1e-4), so when the components were below about 1e-9 (an outcome recorded
// in small units) the limits lost digits or were wrong. Same class as a fault seen in an R package's
// profile intervals (absolute tolerance), checked here by rescaling (c*y, c^2*v) and against
// metafor's converged profile-likelihood interval for a one-term model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const C = require(path.join(root, 'shared/crossed-ma.js'));
const ref = JSON.parse(readFileSync(path.join(here, 'rbug-mf-tol-crossed-ma.json'), 'utf8'));
const SCALES = [1e-6, 1e-4, 1e-3, 1e-2, 1e2, 1e3, 1e5];
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);

function crossed(d, c, method) {
    const k = d.yi.length;
    return C.fit({ yi: d.yi.map(y => y * c), vi: d.vi.map(v => v * c * c),
        columns: { a: d.yi.map((_, i) => 'a' + (i % 4)), b: d.yi.map((_, i) => 'b' + (i % 3)) }, terms: ['a', 'b'], method, profile: true });
}

for (const sn of ['bcg', 'prop']) for (const method of ['REML', 'ML']) {
    test(`crossed-ma ${method}, two crossed terms, ${sn}: components and profile limits scale with c^2`, () => {
        const d = ref[sn], base = crossed(d, 1, method);
        for (const c of SCALES) {
            const f = crossed(d, c, method);
            base.terms.forEach((t, i) => {
                for (const key of ['sigma2', 'lower', 'upper']) {
                    const want = t[key], got = f.terms[i][key] / c / c;
                    if (want === 0) assert.ok(Math.abs(got) < 1e-9 * base.typicalVariance, `c=${c} ${t.name} ${key}: ${got}, expected 0`);
                    else if (!Number.isFinite(want)) assert.equal(f.terms[i][key], want, `c=${c} ${t.name} ${key}`);
                    else assert.ok(rel(got, want) < 1e-6, `c=${c} ${t.name} ${key}: ${got} after rescaling, ${want} at c=1 (rel ${rel(got, want).toExponential(2)})`);
                }
            });
            assert.ok(rel(f.beta[0] / c, base.beta[0]) < 1e-8, `c=${c} pooled estimate`);
            assert.ok(Math.abs(f.I2total - base.I2total) < 1e-6, `c=${c} I2`);
        }
    });
}

for (const sn of ['bcg', 'prop']) {
    test(`crossed-ma REML, one term per study, ${sn}: profile limits equal metafor's at every scale`, () => {
        const d = ref[sn];
        for (const c of [1, ...SCALES]) {
            const f = C.fit({ yi: d.yi.map(y => y * c), vi: d.vi.map(v => v * c * c), columns: { id: d.yi.map((_, i) => 's' + i) }, terms: ['id'], method: 'REML', profile: true });
            const t = f.terms[0];
            assert.ok(rel(t.sigma2 / c / c, d.reml_tau2) < 1e-7, `c=${c} tau2 ${t.sigma2 / c / c} vs ${d.reml_tau2}`);
            assert.ok(rel(t.lower / c / c, d.reml_pl[0]) < 1e-6, `c=${c} lower ${t.lower / c / c} vs ${d.reml_pl[0]}`);
            assert.ok(rel(t.upper / c / c, d.reml_pl[1]) < 1e-6, `c=${c} upper ${t.upper / c / c} vs ${d.reml_pl[1]}`);
        }
    });
}
