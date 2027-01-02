// Lane mpl (metaplus 1.0-10 audit, 24 Dec 2026). Pins: the ML random-effects engines of allmeta do not show the
// faults reproduced in metaplus(random = "normal") on the tested inputs.
//   metaplus fault 1: the fit depends on the units of the outcome (fixed "+ 0.001" start, nlminb on raw parameters):
//     dat.bcg log RR x 1000 gives mu -0.71412, tau2 0.30876 and p 6.5e-05 (natural units: -0.71120, 0.28003, 8.6e-04).
//   metaplus fault 2: a moderator far from zero (year) gives no profile-likelihood CI (NA, NA).
//   metaplus fault 3: a missing value gives the start value with CI NA and p = 1 instead of a stop or a row drop.
// References: cloud webR (R 4.5.1, metafor 4.8-0), not native pc2 output (evidence csmed-evidence/mpl/webr-out/mpl08_ref.out), rma(method = "ML",
// control = list(threshold = 1e-13, maxiter = 10000, stepadj = 0.5)); the profile-likelihood limits are from an
// independent profile (optimize over tau2 for fixed mu, uniroot on the deviance), not from metaplus.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const C = require('../../../../shared/ma-core.js');
const P = require('../../../../shared/pima.js');
const ctx = vm.createContext({ console }); ctx.globalThis = ctx;
vm.runInContext(readFileSync(new URL('../../../../meta-regression/plus-engine.js', import.meta.url), 'utf8'), ctx);

// metafor::escalc(measure = "RR", ...) on metadat::dat.bcg
const yi = [-0.889311333920205449, -1.585388657201430629, -1.348073148299693269, -1.441551190021305384, -0.217547322211295580, -0.786115585818863982, -1.620898223598391752, 0.011952333523840508, -0.469417648738149396, -1.371344803472784424, -0.339358828338390595, 0.445913400571378737, -0.017313948216879815];
const vi = [0.3255847650039613295, 0.1945811213981438470, 0.4153679653679653860, 0.0200100319022475728, 0.0512101721696308632, 0.0069056184559087574, 0.2230172475723151693, 0.0039615792978177295, 0.0564342104632489655, 0.0730247936130289099, 0.0124122139715597199, 0.5325058452001527609, 0.0714046596839862935];
const ablat = [44, 55, 42, 52, 13, 44, 19, 13, 27, 42, 18, 33, 33], year = [1948, 1949, 1960, 1977, 1973, 1953, 1973, 1980, 1968, 1961, 1974, 1969, 1976];
const REF = { tau2: 0.280028137268717, mu: -0.711199135474189, se: 0.171896808776908, plLo: -1.08878906105277, plHi: -0.354975794509067 };
const REG = { b: [6.61092417483135, -0.0308514226597785, -0.00319006208002187], tau2: 0.0268731993145244, LRT: 0.0791006013680402, p: 0.778519967680466 };
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-300, Math.abs(b));

test('ma-core ML (no moderators): metafor value, and tau2, mu and SE follow the units of the outcome (x 1e-6 to x 1e6)', () => {
  for (const s of [1, 1e-6, 1e-4, 1e-2, 1e3, 1e6]) {
    const f = C.pool(yi.map(y => y * s), vi.map(v => v * s * s), { method: 'ML' });
    assert.ok(rel(f.tau2 / (s * s), REF.tau2) < 1e-8, `x${s}: tau2 ${f.tau2 / (s * s)}`);
    assert.ok(rel(f.mu / s, REF.mu) < 1e-8, `x${s}: mu ${f.mu / s}`);
    assert.ok(rel(f.se / s, REF.se) < 1e-8, `x${s}: se ${f.se / s}`);
  }
});

test('ma-core ML: adding a constant to every effect moves mu by that constant and leaves tau2 (10 to -1e6)', () => {
  for (const c of [10, 1e3, 1e5, -1e6]) {
    const f = C.pool(yi.map(y => y + c), vi, { method: 'ML' });
    assert.ok(rel(f.tau2, REF.tau2) < 1e-7, `+${c}: tau2 ${f.tau2}`);
    assert.ok(Math.abs(f.mu - c - REF.mu) < 1e-9 * Math.abs(c), `+${c}: mu ${f.mu - c}`);
  }
});

test('ma-core ML: a missing effect is not replaced by a number (metaplus returns its start value with p = 1)', () => {
  const y = yi.slice(); y[2] = NaN;
  const f = C.pool(y, vi, { method: 'ML' });
  assert.ok(!Number.isFinite(f.mu) && !Number.isFinite(f.se), `mu ${f.mu}, se ${f.se}`);
});

test('pima profile-likelihood CI (converged mode) equals an independent exact profile in natural and large units', () => {
  // Small units (x 1e-2 and below) are left to PR #1251 / #1568, which deal with pimeta's stopping rule.
  for (const s of [1, 1e3, 1e6]) {
    const r = P.cima(yi.map(y => y * s), vi.map(v => Math.sqrt(v) * s), { method: 'PL', tight: true });
    assert.ok(rel(r.lci / s, REF.plLo) < 1e-8, `x${s}: lower ${r.lci / s}`);
    assert.ok(rel(r.uci / s, REF.plHi) < 1e-8, `x${s}: upper ${r.uci / s}`);
  }
  for (const c of [10, 1e3]) {
    const r = P.cima(yi.map(y => y + c), vi.map(Math.sqrt), { method: 'PL', tight: true });
    assert.ok(Math.abs(r.lci - c - REF.plLo) < 1e-8 && Math.abs(r.uci - c - REF.plHi) < 1e-8, `+${c}: ${r.lci - c}, ${r.uci - c}`);
  }
  assert.throws(() => P.cima(yi.map((y, i) => (i === 2 ? NaN : y)), vi.map(Math.sqrt), { method: 'PL' }), /not a finite number/);
});

const fit = (s, a, b, shift) => ctx.AlmMetaPlus.compute({ yi: yi.map(y => y * s), vi: vi.map(v => v * s * s), mods: ablat.map((x, i) => [x * a, (year[i] + shift) * b]), names: ['ablat', 'year'], interaction: false });

test('meta-regression ML panel (ablat + year): metafor values with the uncentred year (metaplus: CI NA)', () => {
  const r = fit(1, 1, 1, 0);
  assert.equal(r.status, 'ok');
  REG.b.forEach((b, j) => assert.ok(rel(r.full.beta[j], b) < 1e-6, `beta${j} ${r.full.beta[j]}`));
  assert.ok(rel(r.full.tau2, REG.tau2) < 1e-6, `tau2 ${r.full.tau2}`);
  assert.ok(Math.abs(r.comparison.LRT - REG.LRT) < 1e-8 && Math.abs(r.comparison.pval - REG.p) < 1e-8, `LRT ${r.comparison.LRT} p ${r.comparison.pval}`);
  assert.ok(r.full.ciLo.every(Number.isFinite) && r.full.ciHi.every(Number.isFinite), 'every coefficient has an interval');
});

test('meta-regression ML panel: slopes, tau2 and the LRT do not depend on the units of the outcome or of a moderator', () => {
  const base = fit(1, 1, 1, 0);
  const cases = [[1e-6, 1, 1, 0], [1e-4, 1, 1, 0], [1e3, 1, 1, 0], [1e6, 1, 1, 0], [1, 1e-3, 1, 0], [1, 1e3, 1, 0], [1, 1, 1e-3, 0], [1, 1, 1e6, 0], [1, 1, 1, -1960]];
  for (const [s, a, b, shift] of cases) {
    const r = fit(s, a, b, shift), tag = `y x${s}, ablat x${a}, year x${b}, year +${shift}`;
    assert.equal(r.status, 'ok', tag);
    assert.ok(rel(r.full.beta[1] / s * a, base.full.beta[1]) < 1e-7, `${tag}: ablat slope`);
    assert.ok(rel(r.full.beta[2] / s * b, base.full.beta[2]) < 1e-7, `${tag}: year slope`);
    assert.ok(rel(r.full.tau2 / (s * s), base.full.tau2) < 1e-7, `${tag}: tau2`);
    assert.ok(Math.abs(r.comparison.LRT - base.comparison.LRT) < 1e-8, `${tag}: LRT ${r.comparison.LRT}`);
  }
});

test('meta-regression ML panel: a missing effect or moderator value is refused, not fitted', () => {
  const c = { yi: yi.slice(), vi, mods: ablat.map((x, i) => [x, year[i]]), names: ['ablat', 'year'], interaction: false };
  c.yi[2] = NaN; assert.equal(ctx.AlmMetaPlus.compute(c).status, 'refused');
  const d = { yi, vi, mods: ablat.map((x, i) => [i === 1 ? NaN : x, year[i]]), names: ['ablat', 'year'], interaction: false };
  assert.equal(ctx.AlmMetaPlus.compute(d).status, 'refused');
});
