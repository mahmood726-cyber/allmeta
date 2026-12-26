// lnM (Nakagawa et al. 2026, doi 10.1111/ele.70428): effect-size-converter/lnm.js against an independent
// base-R reference (validation/lnm/reference.R: numerical gradient and numerical integration, no simulation).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const file = new URL('effect-size-converter/lnm.js', root);
assert.ok(existsSync(file), 'effect-size-converter/lnm.js is missing');
const L = require(file.pathname);
const REF = JSON.parse(readFileSync(new URL('validation/lnm/reference.json', root), 'utf8'));
const near = (a, b, tol, m) => assert.ok(Math.abs(a - b) <= tol, `${m}: ${a} vs ${b}`);
const ind = (o = {}) => ({ design: 'independent', m1: 10, sd1: 2, n1: 30, m2: 7, sd2: 3, n2: 30, ...o });

// Every check against R lives here so that the planted-defect test can run it on a broken copy.
function againstR(M, draws) {
  for (const { input, expected: e } of REF.cases) {
    const s = M.safe(input, { draws, maxTried: 2e7 }), m = JSON.stringify(input);
    near(s.n0, e.n0, 1e-6, 'n0 ' + m); near(s.MSB, e.MSB, 1e-6 * (1 + e.MSB), 'MSB ' + m); near(s.MSW, e.MSW, 1e-6 * (1 + e.MSW), 'MSW ' + m);
    if (e.lnM === null) { assert.equal(s.lnM, null, m); assert.equal(s.varDelta, null, m); assert.equal(s.defined, false); }
    else { near(s.lnM, e.lnM, 1e-9, 'lnM ' + m); near(s.varDelta / e.varDelta, 1, 1e-8, 'delta variance ' + m); }
    near(s.bootMean, e.bootMean, 4.5 * s.mcseYi, 'bootstrap mean ' + m);
    near(s.vi, e.vi, 4.5 * s.mcseVi, 'bootstrap variance ' + m);
    near(s.yi, e.yi, 4.5 * s.mcseYi, 'yi ' + m);
    near(s.undefinedShare, e.undefinedShare, 4.5 * Math.sqrt(e.undefinedShare * (1 - e.undefinedShare) / s.tried) + 3 / s.tried, 'undefined share ' + m);
  }
}
test('plug-in, eq 5 / eq 6 variance and SAFE agree with the R reference', () => againstR(L, 100000));

test('planted defects are caught by the R comparison', () => {
  const src = readFileSync(file, 'utf8');
  const clean = { module: { exports: {} } }; vm.runInNewContext(src, clean); againstR(clean.module.exports, 100000);   // the unbroken copy passes
  for (const [from, to] of [
    ['+ 4 * varDiff * d * d', '+ 2 * varDiff * d * d'],                       // eq 5/6, first bracket
    [': 2 / (N - 2);', ': 2 / (N - 1);'],                                     // eq 5, var(MSW)
    ['2 * x.r * x.r * u1', '2 * x.r * u1'],                                   // eq 6, r squared
    ['2 * p.lnM - mean : null', 'p.lnM : null'],                             // eq 12
    ['if (ratio > 1) kept', 'if (ratio > 1.05) kept'],                        // step 3
    ['- 2 * x.r * u1 * u2) / x.n1', '+ 2 * x.r * u1 * u2) / x.n1'],           // paired s_D^2
    ['return 2 * g;', 'return 2.05 * g;']]) {                                  // chi-square generator
    assert.equal(src.split(from).length, 2, 'defect site not unique: ' + from);
    const box = { module: { exports: {} } }; vm.runInNewContext(src.replace(from, to), box);
    assert.throws(() => againstR(box.module.exports, 100000), assert.AssertionError, 'defect not caught: ' + from);
  }
});

test('the paper: undefined share 63.5% at n = 3 and 7, theta = 0.2; lnM = 0 is |SMD| = 1.41; Table 1', () => {
  near(REF['undefined_3_7_theta0.2'], 0.635, 0.0006, 'noncentral F');
  near(L.dEquivalent(0, 1e12), Math.SQRT2, 1e-9, 'eq 22');
  for (const [y, d] of [[-2, 0.19], [-1.5, 0.32], [-1, 0.52], [-0.7, 0.70], [-0.4, 0.95], [0, 1.41]]) near(L.dEquivalent(y, 1e12), d, 0.0051, 'Table 1');
  const p = L.plugIn(ind()); near(L.dEquivalent(p.lnM, p.n0), p.d, 1e-12, 'eq 21 inverts eq 4');
});

test('eq 12 when defined, eq 13 when not; the mean rule is the bootstrap mean', () => {
  const a = L.safe(ind()), b = L.safe(ind(), { point: 'mean' }), c = L.safe(ind({ m2: 10 }));
  near(a.yi, 2 * a.lnM - a.bootMean, 1e-12, 'eq 12'); assert.equal(a.rule, 'eq 12');
  assert.equal(b.yi, b.bootMean); assert.equal(b.vi, a.vi);
  assert.equal(c.lnM, null); assert.equal(c.yi, c.bootMean); assert.equal(c.rule, 'eq 13');
  assert.ok(L.safe(ind({ m1: 0.46, m2: 0, sd1: 1, sd2: 1, n1: 10, n2: 10 })).nearBoundary);
});

test('seeded: same seed same result, other seed within simulation error; arm swap, unit and sign do not matter', () => {
  const a = L.safe(ind()), o = L.safe(ind(), { seed: 7 });
  assert.equal(L.safe(ind()).yi, a.yi); assert.notEqual(o.yi, a.yi); near(o.yi, a.yi, 6 * a.mcseYi, 'other seed');
  const x = ind({ n1: 12, n2: 28 });
  for (const y of [{ ...x, m1: x.m2, sd1: x.sd2, n1: x.n2, m2: x.m1, sd2: x.sd1, n2: x.n1 }, { ...x, m1: 1000 * x.m1, sd1: 2000, m2: 7000, sd2: 3000 }]) {
    const p = L.safe(x), q = L.safe(y);
    for (const k of ['lnM', 'varDelta', 'yi', 'vi', 'undefinedShare']) near(q[k], p[k], 1e-9, k);
  }
  const p = { design: 'paired', m1: 10, sd1: 2, n1: 20, m2: 7, sd2: 3, r: 0.5 };
  near(L.safe({ ...p, m1: 7, sd1: 3, m2: 10, sd2: 2 }).yi, L.safe(p).yi, 1e-9, 'paired swap');
});

test('unusable input is refused, never NaN', () => {
  for (const [o, re] of [[{ sd1: 0 }, /greater than 0/], [{ sd2: -1 }, /greater than 0/], [{ n1: 1 }, /whole number/], [{ n2: 10.5 }, /whole number/], [{ m1: NaN }, /not a number/], [{ m2: '7' }, /not a number/], [{ sd1: Infinity }, /not a number/], [{ design: 'x' }, /design/]])
    assert.throws(() => L.safe(ind(o)), e => e instanceof RangeError && re.test(e.message), JSON.stringify(o));
  for (const r of [1, -1, 1.2, undefined, NaN]) assert.throws(() => L.safe({ design: 'paired', m1: 1, sd1: 1, n1: 9, m2: 2, sd2: 1, r }), RangeError);
  for (const o of [{ draws: 10 }, { draws: 1500.5 }, { seed: -1 }, { seed: 1.5 }, { point: 'z' }]) assert.throws(() => L.safe(ind(), o), RangeError);
  const hard = L.safe({ design: 'paired', m1: 5, sd1: 1, n1: 40, m2: 5, sd2: 1, r: 0.98 }, { maxTried: 200000 });
  assert.equal(hard.ok, false); assert.match(hard.reason, /bootstrap draws/); assert.equal(hard.yi, undefined);
  for (const o of [{ m1: 1e200, m2: 0 }, { sd1: 1e-200, sd2: 1e-200 }, { m1: 1e300, sd1: 1e299, sd2: 1e299 }]) {
    let s; try { s = L.safe(ind(o)); } catch (e) { assert.ok(e instanceof RangeError); continue; }
    for (const k of ['yi', 'vi', 'sei', 'lnM', 'varDelta']) assert.ok(Number.isFinite(s[k]), k);
  }
});

test('pasted rows: heading, separators, reasons with the row, order does not change a study', () => {
  const t = 'study,m1,sd1,n1,m2,sd2,n2\nA,10,2,30,7,3,30\n\nB;1;1;10;2;1;12\nC\t1\t1\t10\t\t1\t12\nD,1,1\nE,1x,1,10,2,1,12';
  const r = L.parseRows(t, 'independent');
  assert.deepEqual(r.map(x => x.label), ['A', 'B', 'C', 'D', 'E']);
  assert.match(r[2].error, /m2 is blank/); assert.match(r[3].error, /expected 7 columns/); assert.match(r[4].error, /m1 is not a number/);
  assert.deepEqual(L.parseRows('P,1,2,3,4,20,0.5', 'paired')[0].input, { design: 'paired', m1: 1, sd1: 2, m2: 3, sd2: 4, n1: 20, r: 0.5 });
  const f = L.parseRows('A,10,2,30,7,3,30\nB,1,1,10,2,1,12', 'independent').map(x => L.safe(x.input).yi), g = L.parseRows('B,1,1,10,2,1,12\nA,10,2,30,7,3,30', 'independent').map(x => L.safe(x.input).yi);
  assert.deepEqual(f, g.reverse());
  assert.throws(() => L.parseRows(' \n', 'independent'), RangeError); assert.throws(() => L.parseRows('a,1,1,9,1,1,9\n'.repeat(501), 'independent'), /At most 500/);
});

test('the numbers quoted on the page are those of the archived simulation', () => {
  const B = JSON.parse(readFileSync(new URL('validation/lnm/results/sim-B.json', root), 'utf8')), C = JSON.parse(readFileSync(new URL('validation/lnm/results/sim-C.json', root), 'utf8'));
  const panel = readFileSync(new URL('effect-size-converter/lnm-panel.js', root), 'utf8');
  const z = B.settings.find(s => s.theta === '0' && s.k === 20).methods['lnM SAFE paper rule'];
  assert.ok(panel.includes('equivalent of ' + z.est.toFixed(2)), z.est); assert.ok(z.medianLower > 0.1);
  const r = C.settings.map(s => s.tests['lnM SAFE paper rule'].rejects);
  assert.ok(panel.includes(`in ${Math.round(100 * Math.min(...r))}% to ${Math.round(100 * Math.max(...r))}%`), r.join());
});
