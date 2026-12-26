// Truthcert1 CSV import against main's importer (review of #926, round 2). Same property as Pairwise AI's
// (b12-pairwiseai-csv-import): main's importer is the baseline; each column is found by its own name, a field without
// one is read by its place (study 0, events T 1, N T 2, events C 3, N C 4), and the study comes from column 0. For every
// header of five names (all orders) from study, trial, name, ai, bi, ci, di, n1, n2, n1i, n2i, events_t, n_t, events_c,
// n_c and the unknown names x, notes, patients, year (plus 50,000 seeded six-name headers in random case with some cells
// that are not counts, and 20,000 with a CI column holding a range) the page reads each header as main did, except where
// main misread it: the oracle is main's importer with one justified rule per misread (MAIN_MISREADS).
// Round 3: a column named ci made bi the non-events, so `Study,ai,n1,bi,n2,CI` with 0.2-0.9 in CI lost its control
// events. Round 4: the round-3 fix decided the schema from the cells (a whole column had to hold counts), so one
// malformed row changed how every other row was read. The schema now comes from the header names alone
// (schemaFromHeader, shared with Pairwise AI): metafor's cells when ai, bi, ci and di are all named, with any named
// totals checked row by row; ci as the control events only in metafor's ai, n1i, ci, n2i; main's reading by place only
// when no field is named; a field the header does not name is read as main read it (its name rules, else its place),
// with a note. A row with a missing or non-whole
// count is left out and named, and the multi-row property checks that rows never change how other rows are read.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { checkImporter, checkRowIndependence, mainImport, MAIN_MISREADS } from './helpers/pairwise-csv-baseline.mjs';

const ROOT = process.env.TC1_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../Truthcert1');
function fn(s, name) {
  const i = s.indexOf(`function ${name}(`);
  if (i < 0) return '';
  for (let d = 0, j = s.indexOf('{', s.indexOf(')', i)); j < s.length; j++) {
    if (s[j] === '{') d++;
    else if (s[j] === '}' && --d === 0) return s.slice(i, j + 1);
  }
  return '';
}
const SRC = fs.readFileSync(path.join(ROOT, 'app.min.js'), 'utf8');
const c = vm.createContext({});
const ROWS = fn(SRC, 'pairwiseCsvCount') + '\n' + fn(SRC, 'pairwiseCsvRows');
vm.runInContext(['schemaFromHeader', 'pairwiseCsvRow'].map(n => fn(SRC, n)).join('\n') + '\n' + ROWS, c);
const FIELDS = ['name', 'events_t', 'n_t', 'events_c', 'n_c'];
const read = text => { const p = c.pairwiseCsvRows(text); return p && JSON.parse(JSON.stringify({ ...p, rows: p.rows.map(r => Object.fromEntries(FIELDS.map(f => [f, r[f]]))) })); };

test('the import handler reads the file with pairwiseCsvRows', () => {
  assert.equal((SRC.match(/pairwiseCsvRows\(/g) || []).length, 2);   // the definition and the handler
  // main's substring rules are kept only as main's reading of a field the header does not name: once, inside
  // schemaFromHeader, never for a field the header names
  const sub = SRC.match(/e\.includes\("n"\) ?&& ?e\.includes\("t"\)/g) || [];
  assert.equal(sub.length, 1, 'the old substring rule is used outside schemaFromHeader');
  assert.ok(SRC.indexOf(sub[0]) > SRC.indexOf('function schemaFromHeader') && SRC.indexOf(sub[0]) < SRC.indexOf('function pairwiseCsvRow'));
  assert.doesNotMatch(SRC, /function pairwiseCsvColumns/, 'the round-3 resolver is still there');
});

test('the reviewed headers: an unknown label column is column 0, each name on its own', () => {
  // #926 round 2: "trial" was not a label name, and the study labels were lost
  assert.deepEqual(read('trial,events_t,n_t,events_c,n_c\nSmith 2001,1,10,2,10\nJones 2002,2,20,4,20').rows.map(r => r.name), ['Smith 2001', 'Jones 2002']);
  assert.deepEqual(read('x,events_t,n_t,events_c,n_c\nSmith 2001,1,10,2,10').rows[0].name, 'Smith 2001');
  // #906 round 2, same class: ai alone is events T, and n1 is not read twice
  assert.deepEqual(read('study,n1,ai,bi,n_c\nA,100,10,20,110').rows, mainImport('study,n1,ai,bi,n_c\nA,100,10,20,110').rows);
  assert.deepEqual(read('study,ai,bi,ci,di\nA,1,9,2,8').rows, [{ name: 'A', events_t: 1, n_t: 10, events_c: 2, n_c: 10 }]);
  const p = read('study,x,y,z,w\nA,1,10,2,20');
  assert.deepEqual(p.rows, mainImport('study,x,y,z,w\nA,1,10,2,20').rows);
  assert.equal(p.byOrder, true);
});

test('every header main read the same as main; every other one only where main misread it', () => {
  const r = checkImporter(read);
  assert.deepEqual(r.bad, [], 'headers read wrongly, or differently from main where main was right');
  assert.equal(r.n, 1395360 + 50000 + 20000);
  assert.deepEqual([...r.classes.keys()].sort(), [...MAIN_MISREADS].sort());
  // files whose rows are exactly the rows main read: 431,453 of 1,465,360 (every field a header does not name, and every
  // count, is read as main read it; the others differ only by the listed misreads)
  assert.ok(r.equal > 430000, String(r.equal));
});

test('a CI column is not a count, and does not turn bi into non-events (review of #906, round 3)', () => {
  for (const ci of ['CI', 'Ci', 'ci']) {
    const t = `Study,ai,n1,bi,n2,${ci}\nA,10,100,20,110,0.2-0.9`;
    assert.deepEqual(read(t).rows, [{ name: 'A', events_t: 10, n_t: 100, events_c: 20, n_c: 110 }], ci);
    assert.deepEqual(read(t).rows, mainImport(t).rows, ci);
  }
  // round 4: all four cell names are metafor's cells whatever the cells hold (round 3 asserted main's reading of bi as
  // the control events here, which made one malformed row change the schema). Round 6: main read the range in ci as 0
  // (parseInt), so ci is 0 and the cell is named; a cell main had no number for leaves the row out
  const rg = read('Study,ai,bi,ci,di\nA,1,9,0.2-0.9,8');
  assert.deepEqual([rg.rows, rg.skipped, rg.noted], [[{ name: 'A', events_t: 1, n_t: 10, events_c: 0, n_c: 8 }], [], ["Row A, events C: '0.2-0.9' was read as 0 (as earlier versions did); check this cell"]]);
  assert.deepEqual(read('Study,ai,bi,ci,di\nA,1,9,see text,8').skipped, ['A']);
  // totals given: ci is still the control events, and the totals must agree with events + non-events (round 3 asserted
  // 2/20 here, reading bi as the control events)
  assert.deepEqual(read('study,ai,bi,ci,di,n1,n2\nA,1,9,2,18,10,20').rows, [{ name: 'A', events_t: 1, n_t: 10, events_c: 2, n_c: 20 }]);
  assert.deepEqual(read('study,ai,bi,ci,di,n1,n2\nA,1,2,3,4,10,20').skipped, ['A']);
  assert.deepEqual(read('Study,AI,Bi,CI,dI\nA,1,9,2,8').rows, [{ name: 'A', events_t: 1, n_t: 10, events_c: 2, n_c: 10 }]);
  // review of #926, round 6: each count is read as main read it (parseInt): kept silently where it is that number (+10,
  // 10.0, " 10 "), named where it is not (2-3 as 2, 12.5 as 12, 0x10 as 16, 10abc as 10), with a note that it may be
  // wrong; a count main had no number for (blank, NA, text: main put 0) or a negative one leaves the row out. Round 7: a
  // whole number written in another notation (1e1, 1.0e1, .5e1) is that number, where main's parseInt read 1, 1 and 0
  const p = read('study,events_t,n_t,events_c,n_c\nA,1,10,2-3,20\nB,+1, 10 ,2.0,20\nC,1,12.5,2,20\nD,1e1,0x10,10abc,20\nE,1,10,NA,20\nF,1,,2,20\nG,1,-10,2,20\nH,1,10,see text,20\nI,.5e1,1.0e1,2,20');
  assert.deepEqual(p.rows, [{ name: 'A', events_t: 1, n_t: 10, events_c: 2, n_c: 20 }, { name: 'B', events_t: 1, n_t: 10, events_c: 2, n_c: 20 },
    { name: 'C', events_t: 1, n_t: 12, events_c: 2, n_c: 20 }, { name: 'D', events_t: 10, n_t: 16, events_c: 10, n_c: 20 },
    { name: 'I', events_t: 5, n_t: 10, events_c: 2, n_c: 20 }]);
  assert.deepEqual(mainImport('study,events_t,n_t,events_c,n_c\nD,1e1,0x10,10abc,20\nI,.5e1,1.0e1,2,20').rows.map(r => [r.events_t, r.events_c]), [[1, 10], [0, 2]]);
  const may = " (as earlier versions did); check this cell";
  assert.deepEqual(p.noted, [`Row A, events C: '2-3' was read as 2${may}`, `Row C, N T: '12.5' was read as 12${may}`,
    "Row D, events T: '1e1' was read as 10, the whole number it is written as (earlier versions read it as 1)",
    `Row D, N T: '0x10' was read as 16${may}`, `Row D, events C: '10abc' was read as 10${may}`,
    "Row I, events T: '.5e1' was read as 5, the whole number it is written as (earlier versions read it as 0)",
    "Row I, N T: '1.0e1' was read as 10, the whole number it is written as (earlier versions read it as 1)"]);
  assert.deepEqual(p.skipped, ['E', 'F', 'G', 'H']);
  // the handler names each of those cells (row, field, and that it may be wrong), and the rows it left out
  assert.match(SRC, /\(n\.noted\.length\?`\. \$\{n\.noted\.join\("\. "\)\}\.`:""\)/);
  assert.match(SRC, /Left out \$\{n\.skipped\.length\} row\(s\) with a count that is missing, not a number or negative[^`]*: \$\{n\.skipped\.join\(", "\)\}/);
});

test('the check fails on the round-2 resolver, which read a CI column as metafor\'s ci (control)', () => {
  // 1dfb8159: cells = low.includes("ci")
  // the round-2 resolver inside the reader it shipped with (the round-3 reader, which still called pairwiseCsvColumns)
  const old = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'helpers/truthcert1-csv-round3.js'), 'utf8'), old);
  vm.runInContext(`function pairwiseCsvColumns(header) {
  const low = header.map(h => String(h).trim().toLowerCase().replace(/"/g, "")),
    tok = low.map(h => h.replace(/[^a-z0-9]+/g, "_").replace(/^(events?|n|total)(t|c|1|2)i?$/, "$1_$2").split("_").filter(x => x)),
    has = (w, re) => w.some(x => re.test(x)),
    T = /^(t|tx|trt|treat.*|exp|experimental|int|interv.*|active|1)$/,
    C = /^(c|ctl|ctrl|control.*|comp.*|plac.*|2)$/,
    E = /^(events?|deaths?|cases?)$/,
    N = /^(n|totals?|size|sample|patients|participants)$/,
    cells = low.includes("ci"),
    // the names the importer always read come first, then metafor's other names and names such as "Control N"
    old = { et: ["events_t", "ai"], nt: ["n_t", "n1"], ec: cells ? ["events_c"] : ["events_c", "bi"], nc: ["n_c", "n2"] },
    named = { et: [], nt: ["n1i"], ec: cells ? ["ci"] : [], nc: ["n2i"] },
    arm = (f, ev, a, b) => {
      const i = low.findIndex(h => old[f].includes(h));
      return i >= 0 ? i : low.findIndex((h, i) => named[f].includes(h) || (ev ? has(tok[i], E) && !has(tok[i], /^(non|no|without)$/) : has(tok[i], N) && !has(tok[i], E)) && has(tok[i], a) && !has(tok[i], b))
    },
    label = low.findIndex(h => /study|name|author/.test(h));
  return [label >= 0 ? label : low.findIndex(h => /^trial$/.test(h)), arm("et", !0, T, C), arm("nt", !1, T, C), arm("ec", !0, C, T), arm("nc", !1, C, T), cells ? low.indexOf("bi") : -1, low.indexOf("di")]
}`, old);
  const readOld = text => { const p = old.pairwiseCsvRows(text); return p && JSON.parse(JSON.stringify({ ...p, rows: p.rows.map(r => Object.fromEntries(FIELDS.map(f => [f, r[f]]))) })); };
  const r = checkImporter(readOld, { sample6: 0, sampleCi: 3000 });
  assert.ok(r.bad.some(b => /(^|,)(CI|Ci|ci)(,|:)/.test(b)), r.bad.slice(0, 3).join('\n'));
  // it read the range in CI as the control events, so the row did not import as main imported it
  const t = 'Study,ai,n1,bi,n2,CI\nA,10,100,20,110,0.2-0.9';
  assert.notDeepEqual(readOld(t).rows, mainImport(t).rows);
});

test("Codex's files: a malformed row never changes another row, totals are checked (review of #926, round 4)", () => {
  // metafor's cells with totals: control events are ci (main read bi as the control events: 9)
  assert.deepEqual(read('study,ai,bi,ci,di,n1,n2\nA,1,9,2,98,10,100').rows, [{ name: 'A', events_t: 1, n_t: 10, events_c: 2, n_c: 100 }]);
  assert.equal(mainImport('study,ai,bi,ci,di,n1,n2\nA,1,9,2,98,10,100').rows[0].events_c, 9);
  let p = read('study,ai,bi,ci,di,n1,n2\nA,1,9,2,98,10,100\nC,1,9,2,98,11,100');
  assert.deepEqual([p.rows.map(r => r.name), p.skipped, p.cells, p.totalsChecked], [['A'], ['C'], true, true]);
  // ai, n1i, ci, n2i: B's NA leaves B out and A as it was
  const one = read('study,n1i,ci,ai,n2i\nA,100,20,10,110').rows;
  assert.deepEqual(one, [{ name: 'A', events_t: 10, n_t: 100, events_c: 20, n_c: 110 }]);
  p = read('study,n1i,ci,ai,n2i\nA,100,20,10,110\nB,100,NA,10,110');
  assert.deepEqual([p.rows, p.skipped, p.byOrder], [one, ['B'], false]);
  // cells: B's NA leaves B out and A at 1/10 versus 2/100
  p = read('study,ai,bi,ci,di\nA,1,9,2,98\nB,1,9,NA,98');
  assert.deepEqual([p.rows, p.skipped], [[{ name: 'A', events_t: 1, n_t: 10, events_c: 2, n_c: 100 }], ['B']]);
  // a header that names some fields but not all is read as main read it (never newly refused), and the handler names
  // the fields read by place; N T comes from n_t, where main's substring rule took events_t
  p = read('study,events_t,n_t,x,y\nA,1,10,2,20');
  assert.deepEqual([p.rows.map(r => [r.events_t, r.n_t, r.events_c, r.n_c]), p.placed, p.changed], [[[1, 10, 2, 20]], ['events C: column 4', 'N C: column 5'], ['N T: "n_t"']]);
  assert.doesNotMatch(SRC, /does not name a column for/);
  assert.match(SRC, /read by their place \(\$\{n\.placed\.join\(", "\)\}\), as before/);
  assert.match(SRC, /Read from other columns than earlier versions of this page: \$\{n\.changed\.join\(", "\)\}/);
  assert.match(SRC, /read with metafor's cell names/);
});

test('rows are independent: removing, reordering or adding rows never changes how another row is read (round 4)', () => {
  assert.deepEqual(checkRowIndependence(read).bad, []);
  // control: the round-3 reader decided the schema from whole columns, and fails
  const r3 = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'helpers/truthcert1-csv-round3.js'), 'utf8'), r3);
  const read3 = text => { const p = r3.pairwiseCsvRows(text); return p && { ...p, rows: p.rows.map(r => Object.fromEntries(FIELDS.map(f => [f, r[f]]))) }; };
  assert.ok(checkRowIndependence(read3).bad.length > 0, 'the property must reject the round-3 reader');
  assert.equal(read3('study,n1i,ci,ai,n2i\nA,100,20,10,110\nB,100,NA,10,110').rows[0].events_c, 10);
});
