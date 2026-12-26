import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import M from '../../../../shared/multivariate-ma.js';

const fixture = () => JSON.parse(readFileSync(new URL('./p18-r5-reference.json', import.meta.url), 'utf8'));
const source = readFileSync(new URL('../../../../shared/multivariate-ma.js', import.meta.url), 'utf8');
const zeroStudies = v => Array.from({ length: 3 }, () => ({ y: [0, 0], S: [[v, 0], [0, v]] }));
const near = (actual, expected, tolerance, label) => assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
  `${label}: ${actual} versus ${expected}; tolerance ${tolerance}`);
// The recorded generator ran with LF bytes; checkout line endings are not provenance.
const scriptHash = script => createHash('md5').update(script.toString().replace(/\r\n/g, '\n')).digest('hex');

test('control: P18-R5 reference records the executed R script and package version', () => {
  const ref = fixture();
  assert.ok(ref.provenance.R);
  assert.ok(ref.provenance.metafor);
  const script = readFileSync(new URL('./p18-r5-reference.R', import.meta.url));
  assert.equal(ref.provenance.script_md5, scriptHash(script));
  assert.equal(ref.cases.length, 10);
});

test('plant P18-R5 review: R provenance survives a CRLF checkout', () => {
  const lf = readFileSync(new URL('./p18-r5-reference.R', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(scriptHash(lf.replace(/\n/g, '\r\n')), fixture().provenance.script_md5);
});

test('control: LF R provenance matches and a changed calculation is detected', () => {
  const lf = readFileSync(new URL('./p18-r5-reference.R', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(scriptHash(lf), fixture().provenance.script_md5);
  const changed = lf.replace('scales <- c(1,', 'scales <- c(2,');
  assert.notEqual(changed, lf);
  assert.notEqual(scriptHash(changed), fixture().provenance.script_md5);
});

for (const v of [1, 1e-100, 1e100, 1e-200, 1e200]) {
  const kind = v === 1e-200 || v === 1e200 ? 'plant P18-R5' : 'control';
  test(`${kind}: zero-effect bivariate objective remains finite at variance ${v}`, () => {
    const studies = zeroStudies(v);
    const analytic = 2 * Math.log(v) + Math.log(3);
    near(M._objG(studies, [[0, 0], [0, 0]]), analytic, 1e-11, 'generic objective');
    near(M._obj2(studies, 0, 0, 0), analytic, 1e-11, 'bivariate objective');
  });
  test(`${kind}: correlated bivariate objective matches fresh R at scale ${v}`, () => {
    const c = fixture().cases.find(c => c.scale === v && c.shape === 'correlated');
    near(M._objG(c.studies, c.G), c.expected.objective, 1e-11, 'generic versus R');
    near(M._obj2(c.studies, c.G[0][0], c.G[0][1], c.G[1][1]), c.expected.objective, 1e-11, 'bivariate versus R');
  });
  test(`${kind}: full zero-effect fit reaches G=0 at variance ${v}`, () => {
    const fit = M.fit(zeroStudies(v));
    const ref = fixture().cases.find(c => c.scale === v && c.shape === 'zero').expected;
    assert.deepEqual(fit.G, [[0, 0], [0, 0]]);
    assert.deepEqual(fit.mu, [0, 0]);
    assert.equal(fit.optimizer.boundary, 'zero');
    assert.equal(fit.diagnostic.verdict, 'boundary maximum');
    assert.equal(fit.rho, null);
    near(fit.logLik, ref.logLik, 1e-11, 'full-fit logLik');
    for (let j = 0; j < 2; j++) {
      near(fit.muSE[j] / ref.muSE[j], 1, 1e-12, 'relative SE');
      near(fit.muVcov[j][j] / ref.muVcov[j][j], 1, 1e-12, 'relative mean variance');
    }
    assert.equal(fit.muVcov[0][1], 0);
    assert.equal(fit.muVcov[1][0], 0);
  });
}

test('control: non-positive-definite bivariate covariances remain rejected', () => {
  for (const v of [1, 1e-200, 1e200]) for (const rho of [1, 1.5]) {
    const studies = zeroStudies(v).map(s => ({ ...s, S: [[v, rho * v], [rho * v, v]] }));
    assert.equal(M._obj2(studies, 0, 0, 0), Infinity);
    assert.throws(() => M.fit(studies), /positive definite/);
  }
});

test('plant P18-R5: rank polish tolerates a failed numerical profile', () => {
  // Inject the documented _profile failure contract only in the optional rank
  // polish. The public fit must still evaluate its valid zero boundary.
  const context = { profileFailures: 0 };
  const marker = 'function _profile(studies, G) {';
  const optimizer = 'function _nelderMead(f, x0, step, maxit) {';
  assert.ok(source.includes(marker));
  assert.ok(source.includes(optimizer));
  // Force a rank-one starting point; the ordinary zero-effect optimizer can
  // otherwise skip this optional branch, making the injected failure vacuous.
  const ranked = source.replace(optimizer, `${optimizer}
    return { x: [1e-50, 1e-50, 0], f: f([1e-50, 1e-50, 0]) };`);
  runInNewContext(ranked.replace(marker, `${marker}
    if (new Error().stack.includes('rankGradient')) { globalThis.profileFailures++; return null; }`), context);
  const fit = context.AlmMultivariate.fit(zeroStudies(1e-100));
  assert.ok(context.profileFailures > 0, 'rank-profile failure was actually exercised');
  assert.deepEqual(Array.from(fit.G, r => Array.from(r)), [[0, 0], [0, 0]]);
  near(fit.logLik, -2 * Math.log(1e-100) - 2 * Math.log(2 * Math.PI), 1e-11, 'fallback fit');
});

for (const failAt of [0, 2, 3, 6]) test(`${failAt ? 'plant P18-R5' : 'control'}: rank profile failure at call ${failAt}`, () => {
  const context = { rankCalls: 0, profileFailures: 0 };
  const optimizer = 'function _nelderMead(f, x0, step, maxit) {';
  const profile = 'function _profile(studies, G) {';
  assert.ok(source.includes(optimizer) && source.includes(profile));
  // Calls 2/3 are the left/right Hessian probes; call 6 is the line search.
  const injected = source.replace(optimizer, `${optimizer}
    return { x: [0.1, 0.1, 0], f: f([0.1, 0.1, 0]) };`).replace(profile, `${profile}
    if (new Error().stack.includes('rankGradient')) {
      globalThis.rankCalls++;
      if (globalThis.rankCalls === ${failAt}) { globalThis.profileFailures++; return null; }
    }`);
  runInNewContext(injected, context);
  const fit = context.AlmMultivariate.fit(zeroStudies(1));
  assert.ok(context.rankCalls > 0, 'rank polish was exercised');
  assert.equal(context.profileFailures, failAt ? 1 : 0, 'requested profile failure was exercised');
  assert.deepEqual(Array.from(fit.G, r => Array.from(r)), [[0, 0], [0, 0]]);
  near(fit.logLik, -2 * Math.log(2 * Math.PI), 1e-11, 'fallback fit');
});

test('control: ordinary Berkey fit retains fresh metafor parity', () => {
  const ref = fixture().berkey, fit = M.fit(ref.studies);
  for (let j = 0; j < 2; j++) {
    near(fit.mu[j], ref.mu[j], 1e-6, 'Berkey mean');
    near(fit.muSE[j], ref.muSE[j], 1e-6, 'Berkey SE');
    // metafor names these matrix columns; the immutable R fixture retains them.
    for (let k = 0; k < 2; k++) near(fit.G[j][k], ref.G[j][['AL', 'PD'][k]], 1e-6, 'Berkey G');
  }
  near(fit.rho, ref.rho, 1e-6, 'Berkey rho');
  near(fit.logLik, ref.logLik, 1e-6, 'Berkey logLik');
});

// Codex review of #437: a successful-looking fit at an extreme scale must be the right one.
for (const s of [1e-200, 1e-26, 1e-20, 1, 1e22, 1e200]) test(`plant P18-R5 review: rank-one fit at variance ${s} is the analytic one`, () => {
  const fit = M.fit([-2, 0, 2].map(x => ({ y: [x * Math.sqrt(s), x * Math.sqrt(s)], S: [[s, 0], [0, s]] })));
  for (const g of fit.G.flat()) near(g / s, 3.5, 1e-6, 'G');
  for (const se of fit.muSE) near(se / Math.sqrt(s), Math.sqrt(1.5), 1e-6, 'SE');
  for (const mu of fit.mu) near(mu / Math.sqrt(s), 0, 1e-12, 'mean');
  near(fit.rho, 1, 1e-9, 'rho');
  near(fit.logLik, 914.2788415231198 - 2 * (Math.log(s) - Math.log(1e-200)), 1e-6, 'logLik');
  assert.equal(fit.diagnostic.verdict, 'boundary maximum');
});
test('plant P18-R5 review: outcomes in different extreme units and with a huge offset give the same fit', () => {
  const D = [[.1, .4, .02, .005, .03], [.5, .2, .03, -.01, .05], [-.3, .1, .04, .01, .02], [.8, .9, .01, 0, .03], [.2, -.4, .05, .02, .06]];
  const at = (p, q, o = 0) => D.map(d => ({ y: [d[0] * p + o, d[1] * q], S: [[d[2] * p * p, d[3] * p * q], [d[3] * p * q, d[4] * q * q]] }));
  const ref = M.fit(at(1, 1));
  for (const [p, q] of [[1e-30, 1e30], [1e-80, 1], [1, 1e90], [1e-9, 1e9]]) {
    const f = M.fit(at(p, q));
    near(f.G[0][0] / p / p, ref.G[0][0], 1e-8, 'G11'); near(f.G[0][1] / p / q, ref.G[0][1], 1e-8, 'G12'); near(f.G[1][1] / q / q, ref.G[1][1], 1e-8, 'G22');
    near(f.mu[0] / p, ref.mu[0], 1e-8, 'mu1'); near(f.muSE[1] / q, ref.muSE[1], 1e-8, 'se2'); near(f.rho, ref.rho, 1e-8, 'rho');
    near(f.logLik + (D.length - 1) * Math.log(p * q), ref.logLik, 1e-6, 'logLik');
  }
  const moved = M.fit(at(1, 1, 1e8));
  near(moved.G[0][0], ref.G[0][0], 1e-6, 'G11 moved'); near(moved.mu[0] - 1e8, ref.mu[0], 1e-6, 'mu moved'); near(moved.muSE[0], ref.muSE[0], 1e-6, 'SE moved');
});
test('plant P18-R5 review: the scaled objective ignores a common offset', () => {
  const same = v => Array.from({ length: 3 }, () => ({ y: [1e200, 1e200], S: [[v, 0], [0, v]] }));
  near(M._obj2(same(1e200), 0, 0, 0), 922.1326494862865, 1e-9, 'S = 1e200');
  near(M._obj2(same(1e-200), 0, 0, 0), -919.9354249089502, 1e-9, 'S = 1e-200');
});
