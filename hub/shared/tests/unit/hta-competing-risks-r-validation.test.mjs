// HTA competingRisks.js against cmprsk 2.2-12 (cuminc, crr).
// The reference is hta-competing-risks-r-validation.R: cmprsk's Fortran routines (cinc, crst, crrfsv, crrvv)
// transcribed line for line to base R, because the compiled package does not load in webR. The transcription
// reproduces the package's own tests/test.Rout.save to every printed digit (see the PR).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { loadHTA, CORE, readFixture } from './_hta_load.mjs';

const AlmTail = createRequire(import.meta.url)('../../../../shared/upper-tail.js');
const H = loadHTA([...CORE, 'engine/competingRisks.js'], ['CompetingRisksEngine'], { AlmTail });
const fx = readFixture('hta-competing-risks-r-validation.json');
const eng = new H.CompetingRisksEngine();
const ev = s => (s === 0 ? 'censored' : s === 1 ? 'A' : 'B');
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
const rows = c => c.time.map((t, i) => ({ time: t, event: ev(c.status[i]), covariate: c.x[i] }));
const groupsOf = (c, data) => [...new Set(c.group)].sort().map(g => ({ name: 'g' + g, data: data.filter((d, i) => c.group[i] === g) }));

test('fixture covers censored, uncensored, tied and 3-group data', () => {
  assert.ok(fx.cases.length >= 30);
  assert.ok(fx.cases.some(c => !c.censoring) && fx.cases.some(c => c.ng === 3));
});

test('cumulative incidence equals cuminc', () => {
  for (const c of fx.cases) {
    const ci = eng.cumulativeIncidence(rows(c), ['A', 'B']);
    ['A', 'B'].forEach((k, q) => c.cif[q].time.forEach((t, i) => {
      const row = ci[k].find(r => r.time === t);
      assert.ok(row, `${c.id} ${k} t=${t}`);
      assert.ok(Math.abs(row.cif - c.cif[q].est[i]) < 1e-12, `${c.id} ${k} cif at ${t}`);
    }));
  }
});

test('standard error of the cumulative incidence equals cuminc (Aalen variance)', () => {
  for (const c of fx.cases) {
    const ci = eng.cumulativeIncidence(rows(c), ['A', 'B']);
    ['A', 'B'].forEach((k, q) => c.cif[q].time.forEach((t, i) => {
      const row = ci[k].find(r => r.time === t);
      assert.ok(rel(row.se, Math.sqrt(c.cif[q].var[i])) < 1e-9, `${c.id} ${k} se at ${t}: ${row.se} vs ${Math.sqrt(c.cif[q].var[i])}`);
    }));
  }
});

test('cause-specific cumulative hazard equals Nelson-Aalen', () => {
  for (const c of fx.cases) {
    ['A', 'B'].forEach((k, q) => {
      const cs = eng.causeSpecificHazard(rows(c), k);
      c.cumhaz[q].time.forEach((t, i) => assert.ok(rel(cs[i].cumHazard, c.cumhaz[q].H[i]) < 1e-12, `${c.id} ${k}`));
    });
  }
});

test("grayTest equals cuminc's Gray test (statistic, df, p)", () => {
  for (const c of fx.cases) {
    const data = rows(c);
    ['A', 'B'].forEach((k, q) => {
      const gt = eng.grayTest(groupsOf(c, data), k);
      assert.ok(rel(gt.statistic, c.gray[q].stat) < 1e-8, `${c.id} ${k}: ${gt.statistic} vs ${c.gray[q].stat}`);
      assert.equal(gt.df, c.gray[q].df);
      assert.ok(Math.abs(gt.pValue - c.gray[q].p) < 1e-6, `${c.id} ${k} p: ${gt.pValue} vs ${c.gray[q].p}`);
    });
  }
});

test('fineGray equals crr: coefficient, robust standard error, model-based standard error', () => {
  for (const c of fx.cases) {
    const fg = eng.fineGray(rows(c), 'A');
    assert.ok(Math.abs(fg.beta - c.crr.beta) / c.crr.se < 1e-7, `${c.id} beta ${fg.beta} vs ${c.crr.beta}`);
    assert.ok(rel(fg.seBeta, c.crr.se) < 1e-7, `${c.id} se ${fg.seBeta} vs ${c.crr.se}`);
    assert.ok(rel(fg.seBetaNaive, c.crr.se_naive) < 1e-7, `${c.id} naive se`);
  }
});
