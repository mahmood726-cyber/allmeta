/**
 * copas-input.test.mjs -- shared/copas-input.js against R (meta 8.5-0, metasens 1.5-3).
 *
 *   node --test copas/tests/copas-input.test.mjs      (from the repo root)
 *
 * The reference is copas/tests/fixtures/copas-input-fixture.json, written by
 * gen-copas-input-fixture.R from R's own outputs (metabin, metacont, metagen,
 * copas). Deterministic closed forms, so the tolerance is 1e-9 relative-or-
 * absolute: d = |page - R| / max(1, |R|).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const CC = require(path.join(HERE, '..', '..', 'shared', 'copas-core.js'));
globalThis.AlmCopasCore = CC;
const CI = require(path.join(HERE, '..', '..', 'shared', 'copas-input.js'));
const FX = JSON.parse(readFileSync(path.join(HERE, 'fixtures', 'copas-input-fixture.json'), 'utf8'));

const TOL = 1e-9;
const dec = (v) => (v === 'NaN' ? NaN : v === 'Inf' ? Infinity : v === '-Inf' ? -Infinity : v);
function close(page, r, what) {
  r = dec(r);
  if (!Number.isFinite(r)) {
    assert.ok(!Number.isFinite(page) || page === 0, `${what}: R non-finite (${r}), page ${page}`);
    return;
  }
  const d = Math.abs(page - r) / Math.max(1, Math.abs(r));
  assert.ok(d <= TOL, `${what}: page ${page} R ${r} d ${d}`);
}
// A row R leaves without a usable TE or seTE (non-finite, or seTE 0) is one the page excludes.
const rUsable = (te, se) => Number.isFinite(dec(te)) && Number.isFinite(dec(se)) && dec(se) > 0;

for (const sm of ['OR', 'RR', 'RD', 'ASD']) {
  test(`binary ${sm}: TE and seTE equal metabin(Inverse, incr 0.5 only0, allstudies FALSE)`, () => {
    const I = FX.binary.input, R = FX.binary[sm];
    for (let j = 0; j < I.a.length; j++) {
      const r = CI.convertBinary(I.a[j], I.n1[j], I.c[j], I.n2[j], sm);
      const usable = rUsable(R.TE[j], R.seTE[j]);
      assert.equal(r.state === 'ok', usable, `${sm} row ${j + 1}: page ${r.state} (${r.reason}), R TE ${R.TE[j]} seTE ${R.seTE[j]}`);
      if (usable) { close(r.TE, R.TE[j], `${sm} TE row ${j + 1}`); close(r.seTE, R.seTE[j], `${sm} seTE row ${j + 1}`); }
    }
  });
}

for (const sm of ['MD', 'SMD', 'ROM']) {
  test(`continuous ${sm}: TE and seTE equal metacont(Hedges, exact.smd, pooledvar FALSE)`, () => {
    const I = FX.continuous.input, R = FX.continuous[sm];
    for (let j = 0; j < I.n1.length; j++) {
      const r = CI.convertContinuous(I.n1[j], I.m1[j], I.s1[j], I.n2[j], I.m2[j], I.s2[j], sm);
      const usable = rUsable(R.TE[j], R.seTE[j]);
      assert.equal(r.state === 'ok', usable, `${sm} row ${j + 1}: page ${r.state} (${r.reason}), R TE ${R.TE[j]} seTE ${R.seTE[j]}`);
      if (usable) { close(r.TE, R.TE[j], `${sm} TE row ${j + 1}`); close(r.seTE, R.seTE[j], `${sm} seTE row ${j + 1}`); }
    }
  });
}

for (const L of [0.95, 0.9]) for (const ratio of [false, true]) {
  test(`CI input level ${L} ${ratio ? 'ratio' : 'log'} scale: equals metagen(lower, upper, level.ci)`, () => {
    const I = FX.ci.input, R = FX.ci[(ratio ? 'ratio' : 'log') + L];
    for (let j = 0; j < I.lo.length; j++) {
      const tr = (x) => (x === null || x === 'NaN' || x === 'NA' ? null : ratio ? Math.exp(x) : x);
      const r = CI.convertCI(tr(I.te[j]), tr(I.lo[j]), tr(I.up[j]), L, ratio);
      const usable = rUsable(R.TE[j], R.seTE[j]);
      assert.equal(r.state === 'ok', usable, `row ${j + 1}: page ${r.state}, R ${R.TE[j]} ${R.seTE[j]}`);
      if (usable) { close(r.TE, R.TE[j], `TE row ${j + 1}`); close(r.seTE, R.seTE[j], `seTE row ${j + 1}`); }
    }
  });
}

test('convert(): refuses malformed rows by line number and the whole CI conversion on lower > upper', () => {
  const b = CI.convert('# comment\n5,50,8,48\n\n12,10,3,20\n4x,10,3,20\n4,10,3\n-1,10,3,20\n0,0,3,20\n3,25,4,25,Smith, 2001',
                       { mode: 'binary', sm: 'OR' });
  assert.equal(b.refused, null);
  const st = b.rows.map((r) => [r.line, r.state]);
  assert.deepEqual(st, [[2, 'ok'], [4, 'refused'], [5, 'refused'], [6, 'refused'], [7, 'refused'], [8, 'refused'], [9, 'ok']]);
  assert.equal(b.rows[6].label, 'Smith, 2001');
  assert.equal(b.lines.length, 2);
  const c = CI.convert('0.2,0.05,0.35\n0.3,0.5,0.1', { mode: 'ci', level: 0.95, ratio: false });
  assert.match(String(c.refused), /line 2/);
  assert.equal(c.lines.length, 0);
  const s = CI.convert('10,5,-1,12,4,1.2\n20,5.1,1.2,22,4.6,1.1', { mode: 'continuous', sm: 'MD' });
  assert.equal(s.rows[0].state, 'refused');
  assert.equal(s.rows[1].state, 'ok');
});

test('convert(): written lines read back to the same doubles (shortest round trip)', () => {
  const b = CI.convert('49,615,67,624,MRC-1\n44,758,64,771,CDP', { mode: 'binary', sm: 'OR' });
  b.rows.forEach((r, j) => {
    const parts = b.lines[j].split(', ');
    assert.equal(Number(parts[0]), r.TE);
    assert.equal(Number(parts[1]), r.seTE);
    assert.equal(parts.slice(2).join(', '), r.label);
  });
});

test('lineLabel(): rest of the line after the second field, trimmed; null when absent', () => {
  assert.equal(CI.lineLabel('0.25, 0.08'), null);
  assert.equal(CI.lineLabel('0.25, 0.08, Smith 2001'), 'Smith 2001');
  assert.equal(CI.lineLabel('  0.25 0.08   Trial 1, arm A  '), 'Trial 1, arm A');
  assert.equal(CI.lineLabel(',0.25,,0.08,,x\ty'), 'x\ty');
  assert.equal(CI.lineLabel('0.25, 0.08,   '), null);
});

test('studyLabels(): blank -> position among accepted rows; longer than 300 cut', () => {
  const long = 'L'.repeat(300) + 'Z';
  const r = CI.studyLabels(['a', null, '', long]);
  assert.deepEqual(r.labels, ['a', '2', '3', 'L'.repeat(300)]);
  assert.deepEqual(r.cut, [4]);
});

test('textOk(): at most 200 characters counted as code points', () => {
  assert.equal(CI.textOk('a'.repeat(200), 200), true);
  assert.equal(CI.textOk('a'.repeat(201), 200), false);
  assert.equal(CI.textOk('\u{1F600}'.repeat(200), 200), true);
});

test('summaryBlock() and unadjusted(): equal copas() summary and the DL random-effects row', () => {
  const F = FX.fit;
  // DL start in closed form, exactly as the page's startValues('DL').
  const fit = CC.copas({ TE: F.TE, seTE: F.seTE, ngrid: F.ngrid, level_ma: F.level });
  assert.equal(fit.refused, null);
  const s = CI.summaryBlock(fit);
  close(s.gamma0_range[0], F.gamma0_range[0], 'gamma0 lo'); close(s.gamma0_range[1], F.gamma0_range[1], 'gamma0 hi');
  close(s.gamma1_range[0], F.gamma1_range[0], 'gamma1 lo'); close(s.gamma1_range[1], F.gamma1_range[1], 'gamma1 hi');
  close(s.seTE_max, F.seTE_max[0], 'max SE');
  close(s.publprob_range[0], F.publprob_range[0], 'p.publ min'); close(s.publprob_range[1], F.publprob_range[1], 'p.publ max');
  const u = CI.unadjusted(fit);
  close(u.TE, F.TE_random[0], 'TE.random'); close(u.seTE, F.seTE_random[0], 'seTE.random');
  close(u.lower, F.lower_random[0], 'lower.random'); close(u.upper, F.upper_random[0], 'upper.random');
  close(u.statistic, F.statistic_random[0], 'statistic.random'); close(u.p, F.pval_random[0], 'pval.random');
  close(u.tau, F.tau[0], 'tau');
});
