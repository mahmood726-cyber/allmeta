// "Power of a meta-analysis" panel (powerma/metapower.js) against the R package metapower 0.2.2:
// mpower, homogen_power, subgroup_power, mod_power over a grid, the Jackson-Turner distribution function by a
// second quadrature, and seeded simulations (powerma/validate/metapower-reference.R).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, '..', '..', '..', '..', 'powerma');
const M = createRequire(import.meta.url)(join(app, 'metapower.js'));
const ref = JSON.parse(readFileSync(join(app, 'validate', 'metapower-reference.json'), 'utf8'));
const num = (v) => v === 'NaN' ? NaN : v;
const split4 = (v) => { const o = []; for (let i = 0; i < v.length; i += 4) o.push(v.slice(i, i + 4)); return o; };
const opts = (c) => ({ esType: c.es_type, studySize: c.study_size, k: c.k, i2: c.i2, p: c.p, testType: c.test_type, effectSize: c.effect_size, effectSizes: c.effect_sizes, nGroups: c.n_groups,
  conTable: c.con_table, conTables: c.n_groups && c.con_table ? split4(c.con_table) : undefined });
const run = (c) => { try { const o = opts(c); return c.fn === 'mpower' ? M.mpower(o) : c.fn === 'homogen_power' ? M.homogenPower(o) : c.fn === 'subgroup_power' ? M.subgroupPower(o) : M.modPower(o); } catch (e) { if (!e.refusal) throw e; return { refused: e.message }; } };
const by = (fn) => ref.calls.filter((c) => c.fn === fn);
const tag = (c) => JSON.stringify({ ...c, fixed: undefined, random: undefined });

test('reference: calls per function and versions', () => {
  assert.match(ref.info.metapower, /^0\.2\.2/);
  assert.deepEqual([by('mpower').length, by('homogen_power').length, by('subgroup_power').length, by('mod_power').length], [1356, 680, 268, 268]);
  assert.equal(ref.cdf.length, 288); assert.equal(ref.sims.length, 8);
});

test('mpower: common-effect and random-effects power as R returns them (1,356 calls)', () => {
  let mf = 0, mr = 0, gap = 0, n = 0;
  for (const c of by('mpower')) {
    const r = run(c); assert.equal(c.error, undefined, tag(c)); assert.equal(r.refused, undefined, tag(c)); n++;
    assert.equal(r.r.variance, c.variance, 'variance ' + tag(c)); assert.equal(r.r.effect, c.effect, 'effect ' + tag(c));
    mf = Math.max(mf, Math.abs(r.r.fixed - c.fixed)); mr = Math.max(mr, Math.abs(r.r.random - c.random));
    gap = Math.max(gap, Math.abs(r.exact.fixed - c.fixed), Math.abs(r.exact.random - c.random));
    assert.ok(r.exact.fixed >= 0 && r.exact.fixed <= 1 && r.exact.random >= 0 && r.exact.random <= 1);
  }
  console.log(`mpower: ${n} calls; page vs R: common-effect ${mf.toExponential(1)}, random-effects ${mr.toExponential(1)}; effect of metapower's rounding on the power: up to ${gap.toFixed(4)}`);
  assert.ok(mf < 1e-12); assert.ok(mr < 1e-8); assert.ok(gap > 1e-3 && gap < 0.02);
});

test('homogen_power: common-effect lines as R; random-effects line as R where R returns a number', () => {
  let mf = 0, mr = 0, nan = 0, n = 0, worst = 0, me = 0, far = 0;
  for (const c of by('homogen_power')) {
    const r = run(c); assert.equal(c.error, undefined); assert.equal(r.refused, undefined, tag(c)); n++;
    assert.equal(r.r.variance, c.variance, 'variance ' + tag(c));
    c.fixed.forEach((f, i) => { mf = Math.max(mf, Math.abs(r.r.fixed[i] - f)); });
    const rr = num(c.random);
    if (Number.isNaN(rr)) { nan++; assert.ok(Number.isNaN(r.r.random), tag(c)); assert.ok(r.notes.some((t) => /returns NaN/.test(t))); }
    else { mr = Math.max(mr, Math.abs(r.r.random - rr)); const d = Math.abs(rr - c.exactRandom); worst = Math.max(worst, d); if (d > 0.05) far++; }
    me = Math.max(me, Math.abs(r.exact.random - c.exactRandom));
    if (c.i2 === 0) assert.ok(Math.abs(r.exact.random - c.p) < 1e-12, 'no heterogeneity: power equals the level');
  }
  console.log(`homogen_power: ${n} calls; page vs R: common-effect ${mf.toExponential(1)}, random-effects ${mr.toExponential(1)}; R returns NaN in ${nan}; exact value page vs R ${me.toExponential(1)}; metapower's random-effects value is off the exact one by up to ${worst.toFixed(3)} (more than 0.05 in ${far} calls)`);
  assert.ok(mf < 1e-12); assert.ok(mr < 1e-11); assert.ok(me < 1e-13); assert.equal(nan, 225); assert.ok(worst > 0.4); assert.ok(far > 100);
});

test('metapower fault settled by simulation: random-effects power of the homogeneity test', () => {
  // 400,000 simulated meta-analyses per setting (seeded, in R): Monte Carlo SE below 0.0008
  for (const s of ref.sims.filter((x) => x.test === 'homogeneity')) {
    const r = M.homogenPower({ effectSize: 0, studySize: 40, k: s.k, i2: s.i2, esType: 'd' });
    assert.ok(Math.abs(r.exact.random - s.simulated) < 0.003, `exact ${r.exact.random} vs simulated ${s.simulated}`);
    assert.ok(Math.abs(r.r.random - s.simulated) > 0.01, `metapower ${r.r.random} vs simulated ${s.simulated}`);
  }
  const s = ref.sims.find((x) => x.test === 'homogeneity' && x.k === 5), r = M.homogenPower({ effectSize: 0, studySize: 40, k: 5, i2: 0.75, esType: 'd' });
  assert.ok(Math.abs(s.simulated - 0.6677) < 0.001 && Math.abs(r.exact.random - 0.6677) < 0.0001 && r.r.random > 0.99);
});

test('Jackson-Turner random-effects power of the pooled-effect test agrees with simulation', () => {
  const z = M._qnormUpper(0.025);
  for (const s of ref.sims.filter((x) => x.test === 'main')) {
    const p = 1 - (M._cdfJT(z, s.k, s.ncp, s.i2) - M._cdfJT(-z, s.k, s.ncp, s.i2));
    assert.ok(Math.abs(p - s.simulated) < 0.003, `formula ${p} vs simulated ${s.simulated}`);
  }
});

test('subgroup_power and mod_power as R returns them', () => {
  let mf = 0, mr = 0, n = 0, rOnly = 0, both = 0;
  for (const c of by('subgroup_power').concat(by('mod_power'))) {
    const r = run(c);
    if (c.error) { both++; assert.ok(r.refused, 'R refuses, page must too: ' + tag(c)); continue; }
    if (r.refused) { rOnly++; assert.equal(c.es_type, 'r'); assert.equal(c.study_size / c.n_groups, 3); assert.ok(Math.abs(c.fixed - c.p) < 1e-12); continue; }
    n++; assert.ok(Math.abs(r.r.variance - c.variance) <= 1e-15 * c.variance, 'variance ' + tag(c));
    c.effects.forEach((e, i) => assert.ok(Math.abs(r.r.effects[i] - e) < 1e-15));
    mf = Math.max(mf, Math.abs(r.r.fixed - c.fixed)); mr = Math.max(mr, Math.abs(r.r.random - c.random));
  }
  console.log(`subgroup_power and mod_power: ${n} calls; page vs R: common-effect ${mf.toExponential(1)}, random-effects ${mr.toExponential(1)}; refused by both ${both}; computed by R only ${rOnly}`);
  assert.ok(mf < 1e-9); assert.ok(mr < 1e-9); assert.equal(both, 2);
  // three participants per group and correlations: the variance 1/(n - 3) is infinite; R returns the significance level as "power"
  assert.equal(rOnly, 1);
});

test('distribution function of the random-effects statistic: page vs metapower CDF() and vs a second quadrature in R', () => {
  const z = M._qnormUpper(0.025); let m2 = 0, mR = 0, n2 = 0, nR = 0, rOff = 0, rErr = 0;
  for (const c of ref.cdf) {
    const a = M._cdfJT(z, c.k, c.ncp, c.i2), b = M._cdfJT(-z, c.k, c.ncp, c.i2);
    if (c.upper2 !== undefined) { n2++; m2 = Math.max(m2, Math.abs(a - c.upper2), Math.abs(b - c.lower2)); }
    if (c.error) { rErr++; assert.ok(c.k >= 10000); continue; }
    const d = Math.max(Math.abs(a - c.upper), Math.abs(b - c.lower));
    if (c.k <= 3000) { nR++; mR = Math.max(mR, d); } else if (d > 1e-9) rOff++;
  }
  console.log(`distribution function: ${ref.cdf.length} points; page vs metapower CDF() up to 3,000 studies (${nR} points) ${mR.toExponential(1)}; page vs second quadrature (${n2} points, up to 100,000 studies) ${m2.toExponential(1)}; with 10,000 or more studies metapower's integrate() to infinity is wrong at ${rOff} points and stops at ${rErr}`);
  assert.equal(nR, 216); assert.ok(mR < 1e-12); assert.ok(m2 < 1e-10); assert.equal(rOff, 32); assert.equal(rErr, 1);
});

test('refusals', () => {
  const base = { effectSize: 0.3, studySize: 40, k: 10, i2: 0.5, esType: 'd' };
  for (const bad of [{ k: 1 }, { k: 2.5 }, { i2: 1 }, { i2: -0.1 }, { studySize: 0 }, { effectSize: -0.2 }, { esType: 'x' }, { p: 0 }, { testType: 'both' }, { effectSize: NaN }])
    assert.throws(() => M.mpower({ ...base, ...bad }), (e) => e.refusal === true, JSON.stringify(bad));
  assert.throws(() => M.mpower({ ...base, esType: 'r', effectSize: 1 }), (e) => e.refusal);
  assert.throws(() => M.mpower({ ...base, esType: 'or', conTable: [10, 10, 5, 14] }), (e) => e.refusal && /add up to 40/.test(e.message));
  assert.throws(() => M.mpower({ ...base, esType: 'or', conTable: [10, 0, 5, 25] }), (e) => e.refusal);
  assert.throws(() => M.subgroupPower({ nGroups: 2, effectSizes: [0.1, 0.5], studySize: 21, k: 10, esType: 'd' }), (e) => e.refusal && /multiple/.test(e.message));
  assert.throws(() => M.modPower({ nGroups: 2, effectSizes: [0.1, 0.5], studySize: 20, k: 9, esType: 'd' }), (e) => e.refusal && /multiple/.test(e.message));
  assert.throws(() => M.modPower({ nGroups: 3, effectSizes: [0.1, 0.5], studySize: 20, k: 9, esType: 'd' }), (e) => e.refusal);
  assert.throws(() => M.subgroupPower({ nGroups: 2, effectSizes: [0.1, 0.5], studySize: 20, k: 2, esType: 'd' }), (e) => e.refusal && /larger than the number of groups/.test(e.message));
});

test('distribution helpers agree with R', () => {
  // qnorm(0.975), qchisq(0.95, c(1, 9, 49)), pchisq(16.9, 9, ncp = 4, lower.tail = FALSE) from R 4.5.1
  assert.ok(Math.abs(M._qnormUpper(0.025) - 1.959963984540054) < 1e-14);
  assert.ok(Math.abs(M._qchisqUpper(0.05, 1) - 3.841458820694124) < 1e-12);
  assert.ok(Math.abs(M._qchisqUpper(0.05, 9) - 16.918977604620448) < 1e-11);
  assert.ok(Math.abs(M._pchisqNcUpper(M._qchisqUpper(0.05, 9), 9, 4) - 0.2253610196856497) < 1e-12);
  assert.equal(M._round(0.403125, 5), 0.40313); assert.equal(M._round(2.5, 0), 2); assert.equal(M._round(0.3095196, 2), 0.31);
});

test('R code and the power curve', () => {
  assert.equal(M.rCall({ effectSize: 0.25, studySize: 40, k: 10, i2: 0.5, esType: 'd', testType: 'two-tailed', p: 0.05 }, 'mpower'), 'library(metapower)\nmpower(effect_size = 0.25, study_size = 40, k = 10, i2 = 0.5, es_type = "d")');
  assert.match(M.rCall({ nGroups: 2, studySize: 80, k: 6, i2: 0, esType: 'or', p: 0.01, conTables: [[10, 10, 5, 15], [12, 8, 6, 14]] }, 'mod_power'), /mod_power\(n_groups = 2, study_size = 80, k = 6, i2 = 0, es_type = "or", p = 0.01, con_table = list\(g1 = c\(10, 10, 5, 15\), g2 = c\(12, 8, 6, 14\)\)\)/);
  const r = M.mpower({ effectSize: 0.25, studySize: 40, k: 10, i2: 0.5, esType: 'd' }), c = r.curve([5, 10, 20, 40]);
  assert.ok(c.every((x, i) => i === 0 || (x.fixed > c[i - 1].fixed && x.random > c[i - 1].random)));
  assert.equal(c[1].fixed, r.exact.fixed); assert.equal(c[1].random, r.exact.random);
});
