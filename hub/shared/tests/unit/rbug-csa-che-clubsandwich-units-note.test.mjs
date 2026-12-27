// multilevel-ma CHE panel (che-engine.js): say when the R check will not reproduce the CR2 row.
// clubSandwich 0.7.1 (matrix_power, tol = -12) sets adjustment eigenvalues at or below the fixed value 1e-12
// to 0. They are in squared-variance units, so for effect sizes in small units (sampling variances near 1e-6
// or below) its CR2 standard error is too small, down to exactly 0, with fewer degrees of freedom and no
// warning. The page uses a relative rule and is unit-free; its numbers are not changed here. The panel labels
// the row "(clubSandwich)" and prints R code, so it must tell the reader when that code gives another answer.
// Reference: multilevel-ma/validate/che-reference.json (R, metafor + clubSandwich 0.7.1; 524 fits, 40 of them
// on dat.assink2016 divided by 1,000 and 10,000).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const app = join(here, '..', '..', '..', '..', 'multilevel-ma');
const E = createRequire(import.meta.url)(join(app, 'che-engine.js'));
const ref = JSON.parse(readFileSync(join(app, 'validate', 'che-reference.json'), 'utf8'));
const rowsOf = (name, c = 1) => { const s = ref.sets[name]; return s.study.map((st, i) => ({ cluster: st, y: s.yi[i] * c, v: s.vi[i] * c * c })); };
const NOTE = /clubSandwich 0\.7\.1 will not reproduce the CR2 row/;

test('the note appears exactly on the fits where clubSandwich 0.7.1 differs from the exact CR2 value (524 archived fits)', () => {
  const n = { flaggedZero: 0, flaggedSmall: 0, plain: 0 };
  for (const f of ref.fits) {
    const r = E.fit(rowsOf(f.set), { rho: f.rho, model: f.model, method: f.method });
    const ratio = f.exact.club.se / f.exact.cr2se, id = `${f.set} ${f.rho} ${f.model} ${f.method}`;
    const flagged = r.clubSandwich.dropped > 0;
    assert.equal(flagged, r.notes.some((x) => NOTE.test(x)), id + ': note and count agree');
    if (Math.abs(ratio - 1) < 1e-6) { assert.equal(flagged, false, id + ': R agrees, no note'); n.plain++; }
    else { assert.equal(flagged, true, id + `: R's CR2 SE is ${ratio} of the exact value, a note is needed`); if (ratio === 0) n.flaggedZero++; else n.flaggedSmall++; }
  }
  assert.deepEqual(n, { flaggedZero: 20, flaggedSmall: 20, plain: 484 });
});

test('small units: numbers unchanged, note and R code say how to compare; the suggested rescaling removes the note', () => {
  const base = E.fit(rowsOf('assink2016'), { rho: 0.6 });
  assert.equal(base.clubSandwich.dropped, 0);
  assert.ok(!base.notes.some((x) => NOTE.test(x)));
  assert.doesNotMatch(E.rCall(rowsOf('assink2016'), base), /NOTE: with the data in these units/);
  for (const set of ['assink.thousandths', 'assink.tenthousandths']) {
    const c = set === 'assink.thousandths' ? 1000 : 1e4, rows = rowsOf(set), r = E.fit(rows, { rho: 0.6 });
    assert.ok(Math.abs(r.cr2.se * c / base.cr2.se - 1) < 1e-8 && Math.abs(r.cr2.df / base.cr2.df - 1) < 1e-8 && Math.abs(r.cr2.p - base.cr2.p) < 1e-9, set + ': the page result is the rescaled one');
    assert.ok(r.clubSandwich.dropped > 0 && r.clubSandwich.dropped + r.clubSandwich.kept === 100, set + ': counts ' + JSON.stringify(r.clubSandwich));
    assert.ok(r.notes.some((x) => NOTE.test(x) && x.includes('multiply the effect sizes by ' + r.clubSandwich.rescale)));
    const code = E.rCall(rows, r);
    assert.match(code, /# NOTE: with the data in these units clubSandwich 0\.7\.1 discards \d+ of 100 adjustment directions/);
    assert.ok(code.includes('dat$yi <- dat$yi * ' + r.clubSandwich.rescale + ';'));
    assert.ok(code.indexOf('# NOTE') < code.indexOf('coef_test(res'), 'the note comes before the call it is about');
    const again = E.fit(rowsOf(set, r.clubSandwich.rescale), { rho: 0.6 });
    assert.equal(again.clubSandwich.dropped, 0, set + ': after the suggested rescaling nothing is dropped');
    assert.ok(again.clubSandwich.smallestEigenvalue >= 100 * 1e-12);
  }
});

test('ordinary and moderately large units: no note', () => {
  for (const c of [1, 10, 1e3, 1e6, 1.03e7]) {
    const r = E.fit(rowsOf('assink2016', c), { rho: 0.6 });
    assert.equal(r.clubSandwich.dropped, 0, 'x' + c);
    assert.equal(r.clubSandwich.weightDropped, false, 'x' + c);
    assert.ok(!r.notes.some((x) => NOTE.test(x)));
  }
});

test('very large units: clubSandwich returns CR0 as CR2; the page keeps the CR2 value and says so', () => {
  // R (clubSandwich 0.7.1 on rma.mv with the variance components fixed at the rescaled values), dat.assink2016,
  // rho 0.6, CHE, REML: effect sizes x 1.03e7 -> CR2 SE/s 0.0969720180337, df 14.5333375844 (total weight 1.0115e-12);
  // x 1.1e7 -> "CR2" SE/s 0.0933721036339, df 14.6577031961 = its CR0 values (total weight 8.869e-13).
  // csmed-evidence/csa/csa_ref2_webr.R, .out
  const base = E.fit(rowsOf('assink2016'), { rho: 0.6 });
  assert.ok(Math.abs(base.cr2.se - 0.0969720180337) < 1e-9 && Math.abs(base.cr2.df - 14.5333375844) < 1e-7);
  for (const c of [1.1e7, 3e7, 1e8, 1e10]) {
    const rows = rowsOf('assink2016', c), r = E.fit(rows, { rho: 0.6 });
    assert.ok(Math.abs(r.cr2.se / c / base.cr2.se - 1) < 1e-8 && Math.abs(r.cr2.df / base.cr2.df - 1) < 1e-8, 'x' + c + ': page result is the rescaled one');
    assert.ok(Math.abs(r.cr2.se / c - 0.0933721036339) > 3e-3, 'x' + c + ': not the CR0 value that clubSandwich prints');
    assert.equal(r.clubSandwich.weightDropped, true);
    assert.ok(r.notes.some((x) => NOTE.test(x) && /uncorrected \(CR0\) standard error/.test(x)), 'x' + c + ': note');
    assert.match(E.rCall(rows, r), /# NOTE: with the data in these units clubSandwich 0\.7\.1 treats the total weight/);
    const again = E.fit(rowsOf('assink2016', c * r.clubSandwich.rescale), { rho: 0.6 });
    assert.equal(again.clubSandwich.weightDropped, false); assert.equal(again.clubSandwich.dropped, 0);
  }
});
