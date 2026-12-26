// Related-package register row 116 (metapower mpower): the variance of the log odds ratio is rounded to 3 decimals
// (that of d to 5); for large studies it rounds to 0, the noncentrality is infinite and R returns a power of
// exactly 1. The power page shows two columns. Its exact column is right (pinned in relpkg-power-metapower.test.mjs),
// but its "as metapower returns it" column showed "NaN (R gives no value)" in this regime, which is not what R returns
// (1 - pnorm(c - Inf) + pnorm(-c - Inf) = 1 in R), and gave no note about the rounding to 0.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const M = createRequire(import.meta.url)(join(here, '..', '..', '..', '..', 'powerma', 'metapower.js'));

test('normal distribution function at plus and minus infinity', () => {
  assert.equal(M._pnorm(Infinity), 1); assert.equal(M._pnorm(-Infinity), 0);
});

test('row 116: odds ratio 1.02 from 80,000 per study: the metapower column is 1 (variance rounded to 0), the exact column 0.516, and a note says why', () => {
  // 20100 19900 19900 20100: ln OR = 2 ln(20100 / 19900) = 0.0200, v = 2 / 20100 + 2 / 19900 = 0.000200; two studies:
  // ncp = 0.0200 / sqrt(0.0001) = 2.00, power = Phi(0.04) + Phi(-3.96) = 0.516
  for (const tt of ['two-tailed', 'one-tailed']) {
    const r = M.mpower({ studySize: 80000, k: 2, i2: 0.5, esType: 'or', conTable: [20100, 19900, 19900, 20100], testType: tt });
    assert.equal(r.r.variance, 0); assert.equal(r.r.fixed, 1, tt + ' common-effect'); assert.equal(r.r.random, 1, tt + ' random-effects');
    assert.ok(r.notes.some((t) => /rounds to 0/.test(t) && /exactly 1/.test(t)), JSON.stringify(r.notes));
    if (tt === 'two-tailed') assert.ok(Math.abs(r.exact.fixed - 0.516) < 0.001, String(r.exact.fixed));
    assert.ok(r.exact.random < 0.5);
  }
});

test('row 116 neighbour: d = 0.001 with one million per study (variance 0.000004 rounds to 0.00000): metapower column 1, exact column 0.35', () => {
  const r = M.mpower({ effectSize: 0.001, studySize: 1e6, k: 10, i2: 0, esType: 'd' });
  assert.equal(r.r.variance, 0); assert.equal(r.r.fixed, 1); assert.equal(r.r.random, 1);
  assert.ok(Math.abs(r.exact.fixed - 0.3526) < 0.0005);        // ncp = 0.001 / sqrt(4e-6 / 10) = 1.5811
  assert.ok(r.notes.some((t) => /rounds to 0/.test(t)));
  // no effect and a variance of 0: 0 / 0, R gives NaN; the exact column is the level
  const z = M.mpower({ effectSize: 0, studySize: 1e6, k: 10, i2: 0, esType: 'd' });
  assert.ok(Number.isNaN(z.r.fixed)); assert.ok(Math.abs(z.exact.fixed - 0.05) < 1e-12);
});

// ---- second review (reviewer A) ----
test('row 116, one-sided test with an odds ratio below 1: the noncentrality is minus infinity, so the metapower column is 0 (not 1, not -0) and the note says 0', () => {
  // 19900 20100 20100 19900: ln OR = -0.0200; variance rounded to 0; R: 1 - pnorm(c - (-Inf)) = 0
  const r = M.mpower({ studySize: 80000, k: 2, i2: 0.5, esType: 'or', conTable: [19900, 20100, 20100, 19900], testType: 'one-tailed' });
  assert.equal(r.r.variance, 0);
  assert.ok(Object.is(r.r.fixed, 0), 'common-effect ' + r.r.fixed);
  assert.ok(r.r.random >= 0 && r.r.random < 1e-12 && !Object.is(r.r.random, -0), 'random-effects ' + r.r.random);
  assert.ok(r.exact.random >= 0 && r.exact.fixed >= 0);
  const note = r.notes.find((t) => /rounds to 0/.test(t));
  assert.ok(note, JSON.stringify(r.notes));
  assert.match(note, /exactly 0/); assert.doesNotMatch(note, /exactly 1/);
  // the two-sided test of the same table is 1 in R (either tail), and the note says 1
  const t2 = M.mpower({ studySize: 80000, k: 2, i2: 0.5, esType: 'or', conTable: [19900, 20100, 20100, 19900], testType: 'two-tailed' });
  assert.equal(t2.r.fixed, 1); assert.equal(t2.r.random, 1);
  assert.match(t2.notes.find((t) => /rounds to 0/.test(t)), /exactly 1/);
});

test('the power is never below 0 (one-sided test, odds ratio far below 1)', () => {
  // metapower takes d and r as sizes (0 or above), so only odds ratios can sit on the wrong side of a one-sided test
  for (const tab of [[5, 15, 10, 10], [1, 19, 10, 10], [100, 300, 200, 200], [19900, 20100, 20100, 19900], [19000, 21000, 21000, 19000]]) for (const k of [2, 5, 20]) for (const i2 of [0, 0.5, 0.9]) {
    const n = tab.reduce((a, b) => a + b, 0);
    const r = M.mpower({ studySize: n, k, i2, esType: 'or', conTable: tab, testType: 'one-tailed' });
    for (const w of ['r', 'exact']) for (const m of ['fixed', 'random']) assert.ok(r[w][m] >= 0 && r[w][m] <= 1 && !Object.is(r[w][m], -0), `${tab} k ${k} I2 ${i2} ${w} ${m}: ${r[w][m]}`);
  }
});

test('moderator and subgroup power with odds ratios whose rounded variance is 0: returns at once (was an endless loop), metapower column has no value, exact column is finite, a note says why', async () => {
  // run in a child process so that a hang fails the test instead of blocking it
  const { spawnSync } = await import('node:child_process');
  const file = join(here, '..', '..', '..', '..', 'powerma', 'metapower.js');
  const code = `
    const M = require(${JSON.stringify(file)});
    const tabs = [[20100,19900,19900,20100],[20200,19800,19800,20200]];
    const a = M.modPower({ nGroups: 2, studySize: 160000, k: 4, i2: 0, esType: 'or', conTables: tabs });
    const b = M.subgroupPower({ nGroups: 2, studySize: 160000, k: 4, i2: 0, esType: 'or', conTables: tabs });
    const c = M._pchisqNcUpper(3.84, 1, Infinity);
    console.log(JSON.stringify({ a: { v: a.r.variance, rf: a.r.fixed, rr: a.r.random, ef: a.exact.fixed, er: a.exact.random, lam: a.exact.lambdaFixed, notes: a.notes },
      b: { v: b.r.variance, rf: b.r.fixed, ef: b.exact.fixed, notes: b.notes }, c: c }));`;
  const run = spawnSync(process.execPath, ['-e', code], { timeout: 8000, encoding: 'utf8' });
  assert.notEqual(run.error && run.error.code, 'ETIMEDOUT', 'modPower did not return within 8 s');
  assert.equal(run.status, 0, run.stderr || String(run.signal));
  const o = JSON.parse(run.stdout);
  assert.equal(o.c, null);                      // NaN: no value for an infinite noncentrality
  for (const w of ['a', 'b']) {
    assert.equal(o[w].v, 0); assert.equal(o[w].rf, null, w + ' metapower column');
    assert.ok(o[w].ef > 0.05 && o[w].ef <= 1, w + ' exact ' + o[w].ef);
    assert.ok(o[w].notes.some((t) => /rounds to 0/.test(t)), JSON.stringify(o[w].notes));
  }
  // exact column of the moderator test by hand: ln OR = 2 ln(20100/19900) = 0.0200007, 2 ln(20200/19800) = 0.0400053;
  // v1 = 2/20100 + 2/19900 = 2.00005e-4, v2 = 2/20200 + 2/19800 = 2.00020e-4, mean 2.000125e-4;
  // lambda = (k / g) / v * sum (es - mean)^2 = 2 / 2.000125e-4 * 2 * 0.0100023^2 = 2.0008
  assert.ok(Math.abs(o.a.lam - 2.0008) < 0.001, String(o.a.lam));
});

// second check, 26 December 2026: two gaps left in the repair above
test('a huge finite noncentrality returns at once too (d = 1e6 against -1e6: it froze the page), and the values below it are unchanged', async () => {
  const { spawnSync } = await import('node:child_process');
  const file = join(here, '..', '..', '..', '..', 'powerma', 'metapower.js');
  const code = `const M = require(${JSON.stringify(file)}); const out = [];
    for (const e of [1e6, 1e12]) { const r = M.modPower({ nGroups: 2, effectSizes: [e, -e], studySize: 40, k: 10, i2: 0.5, esType: 'd' }); out.push(r.exact.fixed, r.exact.random); }
    console.log(JSON.stringify(out));`;
  const run = spawnSync(process.execPath, ['-e', code], { timeout: 8000, encoding: 'utf8' });
  assert.notEqual(run.error && run.error.code, 'ETIMEDOUT', 'modPower did not return within 8 s');
  assert.deepEqual(JSON.parse(run.stdout), [1, 1, 1, 1]);
  // R: pchisq(3.841459, 1, ncp = 10, lower.tail = FALSE) = 0.8853791 (= Phi(sqrt(10) - 1.959964) + a negligible tail)
  assert.ok(Math.abs(M._pchisqNcUpper(3.841458820694124, 1, 10) - M._pnorm(Math.sqrt(10) - 1.959963984540054) - M._pnorm(-Math.sqrt(10) - 1.959963984540054)) < 1e-12);
});

test('the note for moderator and subgroup power with d names the rounding metapower uses there (5 decimals, not 3)', () => {
  for (const f of ['modPower', 'subgroupPower']) {
    const r = M[f]({ nGroups: 2, effectSizes: [0.001, 0.002], studySize: 4e6, k: 10, i2: 0, esType: 'd' }), note = r.notes.find((t) => /rounds to 0/.test(t));
    assert.equal(r.r.variance, 0); assert.match(note, /to 5 decimals/); assert.doesNotMatch(note, /3 decimals/);
  }
});
