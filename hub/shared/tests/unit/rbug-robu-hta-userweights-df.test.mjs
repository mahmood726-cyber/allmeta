// HTA page, Mathur-VanderWeele panel, robust model with the small-sample correction.
// Register: robumeta 2.1 row 2 (robu.R 529-536). With userweights and small = TRUE robumeta leaves the
// working variances out of the Satterthwaite degrees of freedom. PublicationBias::pubbias_meta calls
// robu() that way, and shared/pubbias-sensitivity.js reproduced it (G'G where G'VG is meant), so the
// page's df, interval and p carried the same fault: on the 13 usable pinned data sets the reported df
// are between 0.41 and 1.40 times the df that the working variances give (and clubSandwich reports).
// The estimate and its standard error are not affected.
// Decision applied (24 Dec rule for values copied from an R package): the package value stays the
// default, the df with the working variances is computed as well, a visible note gives the interval
// and p it leads to whenever they differ, and satterthwaite: "working" makes it the reported one.
// Reference: rbug-robu-hta-userweights-df.R -> .json (robumeta 2.1 as shipped; the same function with
// the working variances restored; clubSandwich::coef_test CR2, equal to the latter to 1.3e-15).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const P = require(path.join(root, 'shared/pubbias-sensitivity.js'));
const REF = JSON.parse(fs.readFileSync(path.join(here, 'rbug-robu-hta-userweights-df.json'), 'utf8'));
const SETS = JSON.parse(fs.readFileSync(path.join(here, 'hta-mathur-vanderweele-r.json'), 'utf8')).sets;
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);
const call = (c, extra) => { const s = SETS[c.set]; return P.meta(Object.assign({ yi: s.yi, vi: s.vi, cluster: s.cluster || undefined, modelType: 'robust', small: true,
  selectionRatio: c.eta, tau2Naive: s.tau2 }, extra)); };

test('reference: 65 fits, clubSandwich agrees with the working-variance df, robumeta does not', () => {
  assert.equal(REF.cases.length, 65);
  let lo = Infinity, hi = 0;
  for (const c of REF.cases) {
    assert.ok(rel(c.df_clubSandwich, c.df_working) < 1e-12, `${c.name} eta ${c.eta}`);
    lo = Math.min(lo, c.df_robumeta / c.df_working); hi = Math.max(hi, c.df_robumeta / c.df_working);
  }
  assert.ok(lo > 0.40 && lo < 0.42 && hi > 1.39 && hi < 1.41, `ratio range ${lo} to ${hi}`);
});

test('default: estimate, SE and df are still the package values (PublicationBias parity is unchanged)', () => {
  for (const c of REF.cases) {
    const r = call(c).stats;
    assert.ok(rel(r.estimate, c.estimate) < 1e-9 && rel(r.se, c.se) < 1e-9, `${c.name} eta ${c.eta} estimate/SE`);
    assert.ok(rel(r.df, c.df_robumeta) < 1e-9, `${c.name} eta ${c.eta} df ${r.df} vs robumeta ${c.df_robumeta}`);
  }
});

test('the df with the working variances is reported beside it and equals clubSandwich', () => {
  for (const c of REF.cases) {
    const r = call(c).stats;
    assert.ok(Number.isFinite(r.dfWorking), `${c.name} eta ${c.eta}: dfWorking is reported`);
    assert.ok(rel(r.dfWorking, c.df_working) < 1e-9, `${c.name} eta ${c.eta} dfWorking ${r.dfWorking} vs ${c.df_working}`);
    assert.ok(rel(r.dfRobumeta, c.df_robumeta) < 1e-9);
    assert.ok(rel(r.working.ciLower, c.ci_working[0]) < 1e-8 && rel(r.working.ciUpper, c.ci_working[1]) < 1e-8, `${c.name} eta ${c.eta} working interval`);
    assert.ok(Math.abs(r.working.pValue - c.p_working) < 1e-9, `${c.name} eta ${c.eta} working p`);
  }
});

test('satterthwaite: "working" makes it the reported df, interval and p', () => {
  for (const c of REF.cases) {
    const r = call(c, { satterthwaite: 'working' }).stats;
    assert.ok(rel(r.df, c.df_working) < 1e-9, `${c.name} eta ${c.eta}`);
    assert.ok(rel(r.ciLower, c.ci_working[0]) < 1e-8 && rel(r.ciUpper, c.ci_working[1]) < 1e-8);
    assert.ok(Math.abs(r.pValue - c.p_working) < 1e-9);
    assert.ok(rel(r.estimate, c.estimate) < 1e-9 && rel(r.se, c.se) < 1e-9);
  }
  assert.throws(() => call(REF.cases[0], { satterthwaite: 'other' }), /satterthwaite/i);
});

test('a visible note gives the working-variance df, interval and p when they differ from the package\'s', () => {
  let noted = 0;
  for (const c of REF.cases) {
    const m = call(c), note = m.warnings.find(w => /degrees of freedom/.test(w));
    if (Math.abs(c.df_robumeta - c.df_working) >= 0.05) {
      assert.ok(note, `${c.name} eta ${c.eta}: note expected (df ${c.df_robumeta} vs ${c.df_working})`);
      assert.ok(note.includes(c.df_working.toFixed(1)) && note.includes(c.df_robumeta.toFixed(1)), note);
      noted++;
    } else assert.equal(note, undefined, `${c.name} eta ${c.eta}: no note when the two agree to one decimal`);
    assert.equal(call(c, { satterthwaite: 'working' }).warnings.find(w => /robumeta 2\.1 and PublicationBias report/.test(w)) !== undefined, Math.abs(c.df_robumeta - c.df_working) >= 0.05);
  }
  assert.ok(noted >= 55, `notes: ${noted}`);
});

test('the fixed model, the large-sample robust model and equal variances are untouched', () => {
  const s = SETS[0];
  const fixed = P.meta({ yi: s.yi, vi: s.vi, modelType: 'fixed', selectionRatio: 4 });
  assert.equal(fixed.stats.dfWorking, undefined);
  assert.equal(fixed.warnings.find(w => /degrees of freedom/.test(w)), undefined);
  const large = P.meta({ yi: s.yi, vi: s.vi, modelType: 'robust', small: false, selectionRatio: 4, tau2Naive: s.tau2 });
  assert.equal(large.stats.df, s.yi.length - 1);
  assert.equal(large.warnings.find(w => /degrees of freedom/.test(w)), undefined);
  // equal sampling variances: the two df coincide, so there is nothing to note
  const eq = P.meta({ yi: [0.9, 0.1, 0.5, -0.2, 0.7, 0.3], vi: [0.04, 0.04, 0.04, 0.04, 0.04, 0.04], modelType: 'robust', small: true, selectionRatio: 3, tau2Naive: 0.02 });
  assert.ok(rel(eq.stats.dfWorking, eq.stats.df) < 1e-12);
  assert.equal(eq.warnings.find(w => /degrees of freedom/.test(w)), undefined);
});
