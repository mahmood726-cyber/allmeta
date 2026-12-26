// Bench: the faults registered for R package meta (r-package-bug-registers/meta_register.csv, written for meta 9.0-0),
// lane A, run against the person-time panel of the mh-peto page (mh-peto/person-time.js, the page's metainc).
//   row 2  Cochran method: excluded studies still shrink the standard error of the pooled rate ratio
//   row 3  Cochran method: one study with a missing count makes the whole common effect result NA
//   (rows 9, 10 analogue) leave-one-out sets and the "leave out studies with no events" option
// Reference: FRESH meta 8.3-0 metainc fits of the studies analysed (R 4.5.1 in webR), 24 sets of 3 to 7 studies, each with a
// zero count and a study with no events in either group; IRR (MH, Cochran, Inverse), IRD (MH, Inverse), IRSD (Inverse);
// all studies, without the double-zero studies, and every leave-one-out set. DL tau^2 (closed form).
// meta 8.3-0 shows both register rows on these inputs: metainc(..., method = "Cochran", exclude = ) keeps the excluded
// study's events in 1/sum(x) + 1/sum(y) (fixture meta_exclude_big), and a missing count gives NA (row3_...).
// Fixture: fixtures/meta-bench-A-binary-person-time.json, made by meta-bench-A-binary.R (MB_PART=persontime).
// What a pass means: the page does not show these specific faults on the tested inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmMhRandom = require('../../../../mh-peto/random-effects.js');
const P = require('../../../../mh-peto/person-time.js');
const fixture = JSON.parse(readFileSync(new URL('../fixtures/meta-bench-A-binary-person-time.json', import.meta.url), 'utf8'));
const rowsOf = (s) => s.e1.map((_, i) => ({ e1: s.e1[i], t1: s.t1[i], e2: s.e2[i], t2: s.t2[i], label: 'S' + (i + 1) }));
const near = (a, b, tol, what) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: page ${a} vs R ${b}`);
const cfgs = Object.keys(fixture.sets[0].ref.full);

test('fixture: meta 8.3-0, 24 person-time sets with zero counts', () => {
  assert.equal(fixture.provenance.meta, '8.3.0'); assert.equal(fixture.sets.length, 24);
  assert.deepEqual(cfgs, ['IRR_MH', 'IRR_Cochran', 'IRR_Inverse', 'IRD_MH', 'IRD_Inverse', 'IRSD_Inverse']);
  for (const s of fixture.sets) assert.ok(rowsOf(s).some((r) => r.e1 === 0 && r.e2 === 0), `set ${s.id} has a study with no events`);
});

test('rows 2, 9, 10: every method on all studies, without the no-event studies and on each leave-one-out set equals a fresh metainc', () => {
  let n = 0, refusedBoth = 0;
  for (const s of fixture.sets) for (const [name, ref] of Object.entries(s.ref)) for (const cfg of cfgs) {
    const [sm, method] = cfg.split('_'), r = ref[cfg], tag = `set ${s.id} ${name} ${cfg}`;
    const rows = rowsOf(s), sub = name.startsWith('loo') ? rows.filter((_, i) => i !== +name.slice(3) - 1) : rows;
    let f = null, err = null;
    try { f = P.fit(sub, { sm, method, tau: 'DL', dropDoubleZero: name === 'nodz' }); } catch (e) { err = e; }
    if (!f) {
      // the page refuses (with a reason) where a group has no events at all; meta returns an estimate with an infinite or zero SE
      assert.match(err.message, /no events/, tag); assert.ok(r.err || !(r.sec > 0) || !Number.isFinite(r.sec) || r.sec === null, `${tag}: R has a usable SE ${r.sec}`); refusedBoth++; continue;
    }
    assert.equal(f.k, r.k, tag + ' k');
    near(f.common.te, r.tec, 1e-10, tag + ' TE.common'); near(f.common.se, r.sec, 1e-10, tag + ' seTE.common');
    near(f.random.te, r.ter, 1e-9, tag + ' TE.random'); near(f.random.se, r.ser, 1e-9, tag + ' seTE.random');
    if (f.k > 1) { near(f.tau2, r.tau2, 1e-9, tag + ' tau2'); near(f.Q, r.Q, 1e-9, tag + ' Q'); }
    n++;
  }
  assert.ok(n > 950 && refusedBoth < 30, `${n} fits compared, ${refusedBoth} refused`);
});

test('row 2: "leave out studies with no events" is the same as deleting those rows (Cochran SE included)', () => {
  for (const s of fixture.sets) for (const cfg of cfgs) {
    const [sm, method] = cfg.split('_'), rows = rowsOf(s), kept = rows.filter((r) => !(r.e1 === 0 && r.e2 === 0));
    let a, b; try { a = P.fit(rows, { sm, method, tau: 'DL', dropDoubleZero: true }); b = P.fit(kept, { sm, method, tau: 'DL' }); } catch (e) { continue; }
    for (const key of ['te', 'se', 'lower', 'upper']) { assert.equal(a.common[key], b.common[key], `set ${s.id} ${cfg} common ${key}`); assert.equal(a.random[key], b.random[key], `set ${s.id} ${cfg} random ${key}`); }
    assert.equal(a.k, b.k); assert.equal(a.tau2, b.tau2); assert.equal(a.Q, b.Q);
    assert.equal(a.studies.length, rows.length, 'left-out studies stay listed'); assert.ok(a.studies.filter((x) => !x.included).every((x) => Number.isNaN(x.wCommon)));
  }
});

test('row 2 in R: metainc(method = "Cochran", exclude = ) differs from the fit without that study; the page has no such route', () => {
  let differ = 0;
  for (const s of fixture.sets) {
    const ex = s.meta_exclude_big.IRR_Cochran, fresh = s.ref['loo' + s.big].IRR_Cochran;
    if (ex.err || fresh.err || ex.sec === null || fresh.sec === null) continue;
    if (Math.abs(ex.sec - fresh.sec) > 1e-6) { differ++; assert.ok(ex.sec < fresh.sec, 'the excluded study shrinks the SE in R'); }
    const f = P.fit(rowsOf(s).filter((_, i) => i !== s.big - 1), { sm: 'IRR', method: 'Cochran', tau: 'DL' });
    near(f.common.se, fresh.sec, 1e-10, `set ${s.id} Cochran SE without study ${s.big}`);
  }
  assert.ok(differ >= 15, `meta 8.3-0 shows the fault on ${differ} of 24 sets`);
});

test('row 3: a missing count is refused line by line; nothing is pooled with it and nothing becomes NA silently', () => {
  assert.equal(fixture.row3_missing_count_set1_study3.Cochran.tec, null, 'R: the Cochran estimate is NA with one missing count');
  for (const bad of ['', 'NA', '.', 'x']) {
    const p = P.parse(`A, 5, 400, 9, 420\nB, ${bad}, 300, 4, 310\nC, 12, 900, 20, 880`);
    assert.equal(p.errors.length, 1); assert.equal(p.errors[0].line, 2); assert.equal(p.rows.length, 2);
  }
  assert.throws(() => P.fit([{ e1: 5, t1: 400, e2: 9, t2: 420 }, { e1: NaN, t1: 300, e2: 4, t2: 310 }], { sm: 'IRR', method: 'Cochran' }), /Study 2 is not valid/);
  assert.throws(() => P.fit([{ e1: 5, t1: 400, e2: 9, t2: 420 }, { e1: null, t1: 300, e2: 4, t2: 310 }], { sm: 'IRR', method: 'Cochran' }), /Study 2 is not valid/);
});
