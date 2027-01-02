// DTA package register (24 Dec 2026), lane B: neighbouring cases on the diagmeta port (dta-sroc/cutoffs.js).
// diagmeta's ipd2diag() builds tables that are consistent by construction (register row D5 is about that function;
// no allmeta page has it, the table is typed in). A typed table can be inconsistent in ways the model cannot see:
// the same study and cutoff twice, group sizes that change between the rows of a study, positives that RISE with the
// cutoff, a study without diseased (or without non-diseased) participants. R fits all of these without a word, and so
// did the page. The numbers stay as they are (R gives the same); the page now says what it found.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const C = require('../../../../dta-sroc/cutoffs.js');
const base = () => C.EXAMPLES.simA.rows.map((r) => ({ study: r[0], cutoff: r[1], TP: r[2], FP: r[3], FN: r[4], TN: r[5] }));
const clean = C.analyse(base(), {});

test('a consistent table gets no data note (the two simulated examples); diagmeta\'s own example has one study with 154 and 155 diseased', () => {
  const rowsOf = (id) => C.EXAMPLES[id].rows.map((r) => ({ study: r[0], cutoff: r[1], TP: r[2], FP: r[3], FN: r[4], TN: r[5] }));
  for (const id of ['simA', 'simD']) assert.deepEqual(C.fit(rowsOf(id), { logCutoff: C.EXAMPLES[id].log, model: 'CI' }).dataNotes, [], id);
  // Schneider2017 as shipped with diagmeta: "Schneider 2013" has TP + FN = 154 in ten rows and 155 at cutoffs 43, 44 and 45
  const s = rowsOf('schneider.log').filter((r) => r.study.trim() === 'Schneider 2013'), tot = s.map((r) => r.TP + r.FN);
  assert.equal(s.length, 13); assert.equal(tot.filter((v) => v === 154).length, 10); assert.equal(tot.filter((v) => v === 155).length, 3);
  assert.deepEqual(s.filter((r) => r.TP + r.FN === 155).map((r) => r.cutoff), [43, 44, 45]);
  const notes = C.fit(rowsOf('schneider.log'), { logCutoff: true, model: 'CI' }).dataNotes;
  assert.equal(notes.length, 1); assert.match(notes[0], /Schneider 2013: 154, 155 diseased/);
});

test('the same study and cutoff entered twice: fitted as two observations (optimal cutoff 26.557 -> 26.528), and now said', () => {
  const rows = base().concat([base()[0]]), A = C.analyse(rows, {});
  assert.ok(Math.abs(clean.optcut.value - 26.5568) < 1e-3 && Math.abs(A.optcut.value - 26.5276) < 1e-3, `${clean.optcut.value} -> ${A.optcut.value}`);
  assert.ok(Array.isArray(A.fit.dataNotes), 'fit.dataNotes');
  assert.equal(A.fit.dataNotes.length, 1);
  assert.match(A.fit.dataNotes[0], /Study 01.*cutoff 20.*twice|more than once/);
});

test('group sizes that differ between the rows of one study are named with the sizes found', () => {
  const rows = base(); rows[1].TP += 200;   // Study 01: 95 diseased at cutoffs 20 and 36, 295 at cutoff 28
  const F = C.fit(rows, {});
  assert.equal(F.dataNotes.length, 1);
  assert.match(F.dataNotes[0], /Study 01/); assert.match(F.dataNotes[0], /diseased/); assert.match(F.dataNotes[0], /95/); assert.match(F.dataNotes[0], /295/);
});

test('positives that rise with the cutoff (impossible for one group of people) are named', () => {
  const rows = base();   // Study 01, cutoffs 20, 28, 36: TP 69, 36, 8. Swap the first and the last.
  [rows[0].TP, rows[2].TP] = [rows[2].TP, rows[0].TP]; [rows[0].FN, rows[2].FN] = [rows[2].FN, rows[0].FN];
  const A = C.analyse(rows, {});
  assert.ok(Math.abs(A.optcut.value - 26.7068) < 1e-3, 'fitted all the same: ' + A.optcut.value);
  assert.equal(A.fit.dataNotes.length, 1);
  assert.match(A.fit.dataNotes[0], /Study 01/); assert.match(A.fit.dataNotes[0], /true positives rise/i);
  // a marker entered the wrong way round would flag every study: one note with the count, not ten
  const rev = C.fit(base().map((r) => Object.assign({}, r, { cutoff: -r.cutoff })), {});
  assert.equal(rev.dataNotes.length, 1); assert.match(rev.dataNotes[0], /10 studies/); assert.match(rev.dataNotes[0], /smaller values indicate disease/);
});

test('a study without diseased participants enters with sensitivity 0.5 at each cutoff (optimal cutoff 26.557 -> 26.211), and now said', () => {
  const rows = base().concat([{ study: 'Z', cutoff: 20, TP: 0, FP: 10, FN: 0, TN: 40 }, { study: 'Z', cutoff: 30, TP: 0, FP: 3, FN: 0, TN: 47 }]), A = C.analyse(rows, {});
  assert.ok(Math.abs(A.optcut.value - 26.2112) < 1e-3, String(A.optcut.value));
  // what the model was given for that study: (0 + 0.5) / (0 + 1)
  const z = A.fit.rows.filter((r) => A.fit.labels[r.s] === 'Z'); assert.ok(z.every((r) => r.sens === 0.5));
  assert.equal(A.fit.dataNotes.length, 1);
  assert.match(A.fit.dataNotes[0], /Z/); assert.match(A.fit.dataNotes[0], /no diseased participants/); assert.match(A.fit.dataNotes[0], /0\.5/);
  const F2 = C.fit(base().concat([{ study: 'Y', cutoff: 20, TP: 10, FP: 0, FN: 5, TN: 0 }]), {});
  assert.match(F2.dataNotes[0], /no non-diseased participants/);
});
