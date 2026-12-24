// Pins: effect-size-converter correlation measures panel (correlation-escalc.js) and the paired common-language
// measure (prepost-escalc.js CLESCN) against classes of a register of faults reported in the R package effectsize:
// K4 chi-squared family for 2x2 tables (rows C006, C028), K6 semi-partial correlation inputs (C084, C085), K2
// probability of superiority (C003), K10/K11 edge inputs and ignored controls. The page does not show these specific
// faults on the tested inputs. Reference: exact algebra and simulation on the page code
// (rbug-es-paired-coverage-reference.json). Two neighbouring faults found on the way have their own draft PRs
// (huge t gives r = 0; limits outside [-1, 1] and sr2 > R2 shown without a note) and are not pinned here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const PP = require('../../../../effect-size-converter/prepost-escalc.js');
function load() {
  const c = { window: {}, document: { readyState: 'loading', addEventListener() {}, getElementById() { return null; } } };
  vm.createContext(c);
  for (const f of ['../../../../shared/effect-size-accuracy.js', '../../../../effect-size-converter/correlation-escalc.js'])
    vm.runInContext(readFileSync(new URL(f, import.meta.url), 'utf8'), c);
  return c.window.AlmCorEscalc || Object.values(c.window).find(o => o && o.MEASURES && o.SOURCES);
}
const CE = load();
const refusal = (f) => { try { f(); return null; } catch (e) { if (e && e.name === 'RangeError') return e.message; throw e; } };
const T = (ai, bi, ci, di) => ({ ai, bi, ci, di });

test('C028: phi is the plain Pearson phi; a perfect table gives no shrunken value and no [1, 1] interval', () => {
  // effectsize: bias-adjusted phi of a perfect 2x2 table is 0.973 while adjusted V is 1. Here phi has one definition.
  for (const vt of ['ST', 'LS', 'CS']) {
    assert.match(refusal(() => CE.compute('PHI', T(10, 0, 0, 10), { vtype: vt })), /variance is zero/);
    const r = CE.compute('PHI', T(12, 5, 3, 9), { vtype: vt });
    assert.ok(Math.abs(r.yi - (12 * 9 - 5 * 3) / Math.sqrt(17 * 12 * 15 * 14)) < 1e-15);
    // phi^2 = chi-squared / n (the uncorrected Pearson statistic)
    const n = 29, E = [17 * 15 / n, 17 * 14 / n, 12 * 15 / n, 12 * 14 / n], O = [12, 5, 3, 9];
    const chi = O.reduce((s, o, i) => s + (o - E[i]) ** 2 / E[i], 0);
    assert.ok(Math.abs(r.yi * r.yi - chi / n) < 1e-14);
    // swapping the rows, or the columns, flips the sign and keeps the variance
    const s = CE.compute('PHI', T(3, 9, 12, 5), { vtype: vt }), c = CE.compute('PHI', T(5, 12, 9, 3), { vtype: vt });
    assert.ok(Math.abs(r.yi + s.yi) < 1e-15 && Math.abs(r.vi - s.vi) < 1e-15 && Math.abs(r.yi + c.yi) < 1e-15);
    assert.match(refusal(() => CE.compute('PHI', T(0, 0, 5, 5), { vtype: vt })), /row or column total is zero/);
    assert.match(refusal(() => CE.compute('PHI', T(0, 5, 0, 5), { vtype: vt })), /row or column total is zero/);
  }
  assert.match(refusal(() => CE.compute('PHI', T(-1, 5, 3, 5))), /non-negative/);
});

test('C006: phi intervals cover about as often as stated in a small-table scenario (n = 50, phi = 0.3)', () => {
  // effectsize 1.0.3 bias-adjusted Cramer V, two-sided: 0.957 (2x2, n = 50) down to 0.678 (5x5, n = 100).
  let s = [50 * 31 + 30, 362436069, 521288629, 88675123];
  const u = () => { const t = s[0] ^ (s[0] << 11); s[0] = s[1]; s[1] = s[2]; s[2] = s[3]; s[3] = (s[3] ^ (s[3] >>> 19) ^ t ^ (t >>> 8)) >>> 0; return (s[3] + 0.5) / 4294967296; };
  for (let i = 0; i < 20; i++) u();
  const phi = 0.3, n = 50, P = [0.25 + phi / 4, 0.25 - phi / 4, 0.25 - phi / 4, 0.25 + phi / 4], reps = 3000;
  const hit = { PHI: 0, ZPHI: 0 }; let k = 0;
  for (let rep = 0; rep < reps; rep++) {
    const c = [0, 0, 0, 0];
    for (let i = 0; i < n; i++) { const x = u(); c[x < P[0] ? 0 : x < P[0] + P[1] ? 1 : x < P[0] + P[1] + P[2] ? 2 : 3]++; }
    let a, z;
    if (refusal(() => { a = CE.compute('PHI', T(...c)); z = CE.compute('ZPHI', T(...c)); }) !== null) continue;
    k++;
    if (a.lb <= phi && a.ub >= phi) hit.PHI++;
    if (z.lb <= Math.atanh(phi) && z.ub >= Math.atanh(phi)) hit.ZPHI++;
  }
  assert.ok(k > 0.99 * reps);
  assert.ok(hit.PHI / k > 0.92 && hit.PHI / k < 0.97, `PHI coverage ${hit.PHI / k}`);
  assert.ok(hit.ZPHI / k > 0.93 && hit.ZPHI / k < 0.975, `ZPHI coverage ${hit.ZPHI / k}`);
});

test('K6: semi-partial and partial correlation inputs that cannot be scored are refused with a reason', () => {
  const S = (o) => ({ ti: 2, mi: 3, ni: 50, r2i: 0.3, ...o });
  assert.match(refusal(() => CE.compute('SPCOR', S({ r2i: -0.1 }), { source: 't' })), /R² must be between 0 and 1/);
  assert.match(refusal(() => CE.compute('SPCOR', S({ r2i: 1.2 }), { source: 't' })), /R² must be between 0 and 1/);
  assert.match(refusal(() => CE.compute('SPCOR', S({ mi: 0 }), { source: 't' })), /at least 1/);
  assert.match(refusal(() => CE.compute('SPCOR', S({ ni: 4, mi: 3 }), { source: 't' })), /degrees of freedom/);
  assert.match(refusal(() => CE.compute('SPCOR', S({ ni: 5, mi: 3 }), { source: 't' })), /beyond ±1.*t statistic is too large/);
  assert.match(refusal(() => CE.compute('SPCOR', S({ r2i: 1 }), { source: 't' })), /variance is zero/);
  assert.match(refusal(() => CE.compute('PCOR', { ri: 1.2, mi: 1, ni: 30 }, { source: 'r' })), /beyond ±1/);
  assert.match(refusal(() => CE.compute('PCOR', { ri: 1, mi: 1, ni: 30 }, { source: 'r' })), /variance is zero/);
  assert.match(refusal(() => CE.compute('ZPCOR', { ri: 0.3, mi: 1, ni: 3 }, { source: 'r' })), /ni - mi - 2/);
  // t = 0 is a correlation of exactly 0 with a proper interval; the sign of t is the sign of r
  const z = CE.compute('SPCOR', S({ ti: 0 }), { source: 't' });
  assert.ok(z.yi === 0 && z.lb < 0 && z.ub > 0 && Math.abs(z.lb + z.ub) < 1e-15);
  assert.ok(CE.compute('SPCOR', S({ ti: -2 }), { source: 't' }).yi === -CE.compute('SPCOR', S({}), { source: 't' }).yi);
  // sr = t sqrt(1 - R2) / sqrt(n - m - 1); pr = t / sqrt(t^2 + n - m - 1)
  assert.ok(Math.abs(CE.compute('SPCOR', S({}), { source: 't' }).yi - 2 * Math.sqrt(0.7) / Math.sqrt(46)) < 1e-15);
  assert.ok(Math.abs(CE.compute('PCOR', { ti: 2, mi: 3, ni: 50 }, { source: 't' }).yi - 2 / Math.sqrt(4 + 46)) < 1e-15);
});

test('K11: every option of the panel is honoured or refused, never silently ignored', () => {
  assert.match(refusal(() => CE.compute('PHI', T(12, 5, 3, 9), { vtype: 'XX' })), /does not accept vtype/);
  assert.match(refusal(() => CE.compute('PHI', T(12, 5, 3, 9), { to: 'sometimes' })), /Unknown 'to'/);
  assert.match(refusal(() => CE.compute('PHI', T(12, 5, 3, 9), { add: -1 })), /non-negative/);
  assert.match(refusal(() => CE.compute('PCOR', { ti: 2, mi: 3, ni: 50 }, { source: 'means' })), /Unknown input type/);
  const none = CE.compute('PHI', T(12, 5, 3, 9)), all = CE.compute('PHI', T(12, 5, 3, 9), { add: 0.5, to: 'all' });
  assert.ok(none.yi !== all.yi && all.extra.cells[0] === 12.5);
  const st = CE.compute('PHI', T(12, 5, 3, 9), { vtype: 'ST' }), ls = CE.compute('PHI', T(12, 5, 3, 9), { vtype: 'LS' });
  assert.ok(st.vi !== ls.vi && st.yi === ls.yi);
  assert.match(CE.rCall(all), /add = 0\.5, to = "all"/);
});

test('K2 (C003): CLESCN is pnorm(d / sqrt 2) on the pooled SD, the escalc definition, for any correlation', () => {
  // The register row is about effectsize dividing by sqrt(2) for one-sample data, where P(X > mu) = pnorm(d).
  // CLESCN is a two-time-point measure: P(time-1 score > time-2 score) for independent draws, which is pnorm(d / sqrt 2).
  // Monte Carlo of that probability under the model (delta 1.5, both SDs 1): 0.8556.
  const v = { m1i: 1.5, m2i: 0, sd1i: 1, sd2i: 1, ni: 12 };
  for (const ri of [0, 0.5, 0.8, 0.95]) assert.ok(Math.abs(PP.compute('CLESCN', { ...v, ri }).yi - 0.8555778168267576) < 1e-13);
  assert.equal(PP.compute('AUCCN', { ...v, ri: 0.8 }).yi, PP.compute('CLESCN', { ...v, ri: 0.8 }).yi);
  let s = 12345, hits = 0; const N = 200000;
  const u = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s + 0.5) / 4294967296; };
  const rn = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
  for (let i = 0; i < N; i++) if (rn() + 1.5 > rn()) hits++;
  assert.ok(Math.abs(hits / N - 0.8555778) < 0.004);
  assert.match(refusal(() => PP.compute('CLESCN', { ...v, ri: 0.5, sd1i: 0, sd2i: 0 })), /undefined/);
});
