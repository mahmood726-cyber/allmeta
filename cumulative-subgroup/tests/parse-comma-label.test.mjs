import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// cumulative-subgroup parseStudies, run from the page's own source (lane hf1, reviews of PR #590;
// cases from the Codex review). Parser requirement checks, not a substitute for the Playwright spec
// hub/shared/tests/cumulative-subgroup-comma-label.spec.mjs.
// Run from the repository root: node --test cumulative-subgroup/tests/parse-comma-label.test.mjs
const html = fs.readFileSync(process.env.CUMSUB_PAGE || new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    function parseStudies(text) {');
const end = html.indexOf('    // ---- Pooling ----', start);
const extracted = vm.runInNewContext('(' + html.slice(start, end).trim() + ')');
const parse = text => JSON.parse(JSON.stringify(extracted(text)));
const rest = '\nJones B, -0.31, 0.14\nTrial C, 0.04, 0.19';
const compact = rows => rows.map(s => [s.label, s.est, s.se, s.year, s.group]);

test('numeric comma-split label keeps main\'s reading with a warning on line 1 (round-7 decision)', () => {
  const r = parse('Smith, 2020, 0.22, 0.11' + rest);
  assert.equal(r.studies.length, 3);
  assert.match(r.warnings.join(' | '), /Line 1:[^|]*"Smith, 2020"/);
});
test('shift with year/group counts comments and blank lines', () => {
  const r = parse('# label, est, se, year, group\nA,-0.2,0.1,2015,G1\n\nSmith,2020,0.22,0.11,2019,G2\nB,-0.1,0.12,2016,G2');
  // Main read the 6-field row (fields after the 5th ignored): read so, and named on its line (12 Dec review).
  assert.deepEqual(compact(r.studies), [['A',-0.2,0.1,2015,'G1'],['Smith',2020,0.22,0.11,'2019'],['B',-0.1,0.12,2016,'G2']]);
  assert.doesNotMatch(r.warnings.join(' '), /refused/);
  assert.match(r.warnings.join(' | '), /Line 4: 6 fields[^|]*quote the label/);
});
test('text comma-split label is skipped with a warning naming the repair, not silently as a header', () => {
  const r = parse('Smith, J, 0.22, 0.11' + rest);
  assert.deepEqual(r.studies.map(s => s.label), ['Jones B', 'Trial C']);
  assert.match(r.warnings.join(' '), /Line 1: non-numeric est or SE; row skipped\. If a comma inside an unquoted label/);
});
test('quoted label preserves estimate and SE', () => {
  const r = parse('"Smith, 2020",0.22,0.11' + rest);
  assert.equal(r.studies.length, 3);
  assert.deepEqual(compact(r.studies)[0], ['Smith, 2020', 0.22, 0.11, null, null]);
  assert.deepEqual(r.warnings, []);
});
test('example, header, trailing comma, and homogeneous numeric group inputs remain accepted', () => {
  const example = vm.runInNewContext(html.match(/const EXAMPLE = (.*);/)[1]);
  assert.equal(parse(example).studies.length, 9);
  assert.deepEqual(parse(example).warnings, []);
  const h = parse('label, logOR, SE, year, group\nA,0.1,0.1,2001,G1,\nB,0.2,0.2,2002,G2,\nC,0.3,0.15,2003,1\nD,0.4,0.3,2004,2');
  assert.deepEqual(h.warnings, []);
  assert.deepEqual(compact(h.studies), [['A',0.1,0.1,2001,'G1'],['B',0.2,0.2,2002,'G2'],['C',0.3,0.15,2003,'1'],['D',0.4,0.3,2004,'2']]);
  assert.deepEqual(compact(parse('A,0.1,0.1,1\nB,0.2,0.2,2\nC,0.3,0.15,2015').studies), [['A',0.1,0.1,null,'1'],['B',0.2,0.2,null,'2'],['C',0.3,0.15,2015,null]]);
});
test('optional numeric group may be absent on another row', () => {
  const r = parse('A,0.1,0.1,1\nB,0.2,0.2,2\nC,0.3,0.15');
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(compact(r.studies), [['A',0.1,0.1,null,'1'],['B',0.2,0.2,null,'2'],['C',0.3,0.15,null,null]]);
});
test('properly quoted label does not trigger a comma-shift diagnosis', () => {
  const r = parse('"Smith, J",0.1,0.1,1\nB,0.2,0.2,2\nC,0.3,0.15');
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(compact(r.studies)[0], ['Smith, J',0.1,0.1,null,'1']);
  assert.equal(r.studies.length, 3);
});
test('fractional year may be absent on another row', () => {
  const r = parse('A,0.1,0.1,1992.5\nB,0.2,0.2,2010.1\nC,0.3,0.15');
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(compact(r.studies), [['A',0.1,0.1,1992.5,null],['B',0.2,0.2,2010.1,null],['C',0.3,0.15,null,null]]);
});
test('missing group does not make another fractional-year row malformed', () => {
  const r = parse('A,0.1,0.1,1992.5,G1\nB,0.2,0.2,2010.1,\nC,0.3,0.15,2012,G2');
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(compact(r.studies), [['A',0.1,0.1,1992.5,'G1'],['B',0.2,0.2,2010.1,null],['C',0.3,0.15,2012,'G2']]);
});
test('existing invalid-SE warning counts blank physical lines', () => {
  const r = parse('# comment\n\nA,0.1,0.1\n\nB,0.2,0');
  assert.equal(r.studies.length, 1);
  assert.match(r.warnings[0], /^Line 5:/);
});
test('existing warning counts a quoted multiline label', () => {
  const r = parse('"A\nB",0.1,0.1\n\nC,0.2,0');
  assert.equal(r.studies.length, 1);
  assert.match(r.warnings[0], /^Line 4:/);
});
test('zero estimate and string zero group are retained', () => {
  const r = parse('A,0,0.1,0\nB,0.2,0.2,1');
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(compact(r.studies)[0], ['A',0,0.1,null,'0']);
});
test('a header row declares the optional columns, so a row that omits one is not a split label', () => {
  const r = parse('label, est, se, group\nA,0.1,0.1,1\nC,0.3,0.15');
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(compact(r.studies), [['A',0.1,0.1,null,'1'],['C',0.3,0.15,null,null]]);
});
test('a row wider than its header is read as on main and named on its line (was refused; 12 Dec review)', () => {
  const r = parse('label, est, se\nSmith, 2020, 0.22, 0.11' + rest);
  assert.deepEqual(compact(r.studies)[0], ['Smith',2020,0.22,0.11,null]);
  assert.equal(r.studies.length, 3);
  assert.match(r.warnings.join(' | '), /Line 2: 4 fields where the header has 3[^|]*quote the label/);
});
test('the warning names both repairs, not only quoting', () => {
  const w = parse('Smith, 2020, 0.22, 0.11' + rest).warnings.join(' ');
  assert.match(w, /quote the label/);
  assert.match(w, /header line/);
});
test('line numbering is linear in the input size', () => {
  const big = Array.from({length: 20000}, (_, i) => 'S' + i + ',0.1,0.1').join('\n');
  const t0 = performance.now();
  const r = parse(big);
  const ms = performance.now() - t0;
  assert.equal(r.studies.length, 20000);
  assert.ok(ms < 2000, 'parse of 20000 rows took ' + Math.round(ms) + ' ms');
});
// Claude review of #768: a comma in EVERY label leaves no row wider than the others.
test('every row with an unquoted "Author, Year" label is flagged on its line, never silent (round-7 decision)', () => {
  const r = parse('Smith, 2020, 0.22, 0.11\nJones, 2019, -0.31, 0.14\nTrial, 2018, 0.04, 0.19');
  // Read as main reads it (Jones's "SE" -0.31 is then invalid and that row is dropped with its own warning).
  assert.equal(r.studies.length, 2);
  assert.deepEqual(r.warnings.filter(w => /quote the label/.test(w)).map(w => w.match(/^Line (\d+):/)[1]), ['1', '2', '3']);
});
test('every row split with year and group columns is flagged too', () => {
  const r = parse('Smith, 2020, 0.22, 0.11, G1\nJones, 2019, -0.31, 0.14, G2\nTrial, 2018, 0.04, 0.19, G1');
  assert.equal(r.warnings.filter(w => /quote the label/.test(w)).length, 3);
  assert.match(r.warnings[0], /^Line 1:.*4th field 0\.11/);
});
test('every row with an unquoted "Author, Initial" label warns per line, none skipped silently as a header', () => {
  // A text estimate may be a split label or a bad value: each row is skipped as on main, and each
  // warning names the repair (not certain enough to refuse: CI review of the round-7 build).
  const r = parse('Smith, J, 0.22, 0.11\nJones, K, -0.31, 0.14\nLee, M, 0.04, 0.19');
  assert.deepEqual(r.studies, []);
  assert.deepEqual(r.warnings.map(w => w.match(/^Line (\d+): non-numeric est or SE; row skipped\. If a comma/)[1]), ['1', '2', '3']);
});
test('whole-number order and fractional calendar years in the year column stay accepted', () => {
  assert.deepEqual(parse('A,0.1,0.1,1,G1\nB,0.2,0.2,2,G2\nC,0.3,0.15,3,G1').warnings, []);
  assert.deepEqual(parse('A,0.1,0.1,1992.5\nB,0.2,0.2,2010.1\nC,0.3,0.15,2011.25').warnings, []);
});
test('a fractional order column with ordinary estimates stays accepted (dat.assink2016 "year" 4.5)', () => {
  const r = parse('S1, 0.9066, 0.1, 4.5, \nS2, 0.4295, 0.12, 4.5, \nS3, 0.2679, 0.2, 7.25, ');
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(compact(r.studies).map(x => x[3]), [4.5, 4.5, 7.25]);
});
// Codex/agy review of #768 (9 Dec 2026).
test('a minority row with the optional order and group columns is read (round-4 design; round 3 refused it)', () => {
  const r = parse('A,0.1,0.1\nB,0.2,0.2\nC,0.3,0.15,3,G1');
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(compact(r.studies)[2], ['C',0.3,0.15,3,'G1']);
  const h = parse('label, est, se, year, group\nA,0.1,0.1\nB,0.2,0.2\nC,0.3,0.15,3,G1');
  assert.deepEqual(h.warnings, []);
  assert.deepEqual(compact(h.studies)[2], ['C',0.3,0.15,3,'G1']);
  const q = parse('A,0.1,0.1\nB,0.2,0.2\n"C",0.3,0.15,1992.5,G1');
  assert.deepEqual(q.warnings, []);
  assert.deepEqual(compact(q.studies)[2], ['C',0.3,0.15,1992.5,'G1']);
});
test('a header naming the year column accepts estimates in 1000-2100 with a fractional order', () => {
  const r = parse('label, est, se, year\nA,1500,20,0.5\nB,1600,30,0.25\nC,1450,25,1.5');
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(compact(r.studies), [['A',1500,20,0.5,null],['B',1600,30,0.25,null],['C',1450,25,1.5,null]]);
});
test('an "Author, Year" shift is flagged when the SEs have one decimal', () => {
  const r = parse('Smith, 2020, 0.22, 0.1\nJones, 2019, -0.31, 0.2\nTrial, 2018, 0.04, 0.3');
  assert.equal(r.warnings.filter(w => /quote the label/.test(w)).length, 3);
  assert.match(r.warnings[0], /^Line 1:.*4th field 0\.1\b/);
});
test('a wider row with a whole-number estimate is read as on main and flagged as a possible split', () => {
  const r = parse('Trial 1, 2, 0.3, 0.1\nB,0.2,0.2\nC,0.3,0.15');
  assert.deepEqual(compact(r.studies)[0], ['Trial 1', 2, 0.3, null, '0.1']);
  assert.match(r.warnings.join(' | '), /Line 1:[^|]*quote the label/);
});
// Codex/agy review round 2 of #768 (9 Dec 2026).
test('round 2: a minority row with a fractional optional order and group is read under a header', () => {
  const r = parse('label,est,se,year,group\nA,0.1,0.1\nB,0.2,0.2\nC,0.3,0.15,4.5,G1');
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(compact(r.studies)[2], ['C',0.3,0.15,4.5,'G1']);
});
test('round 2: quoted labels with estimates in 1000-2100 and fractional orders are accepted', () => {
  const r = parse('"Smith, J",1500,20,0.5\n"Jones, K",1600,30,0.25\n"Lee, M",1450,25,1.5');
  assert.deepEqual(r.warnings, []);
  // Headerless 4-column rows keep the documented rule (a number shorter than 4 characters is the group).
  assert.deepEqual(compact(r.studies).map(x => [x[0], x[1], x[2]]), [['Smith, J',1500,20],['Jones, K',1600,30],['Lee, M',1450,25]]);
});
test('round 2/7: a stray trailing comma keeps main\'s reading (year) and is flagged', () => {
  // Round 2 read B's 2 as a group; the round-7 decision keeps main's reading and warns instead.
  const r = parse('A,0.1,0.1,1\nB,0.2,0.2,2,\nC,0.3,0.15,1');
  assert.match(r.warnings.join(' | '), /Line 2:[^|]*trailing comma/);
  assert.deepEqual(compact(r.studies).map(x => [x[3], x[4]]), [[null,'1'],[2,null],[null,'1']]);
  // Text in the year column before an empty 5th field: main reads no year and no group. Round 2 moved the
  // text into the group; that is undone below (Codex review of #768 @236000f1).
  const t = parse('A,0.1,0.1,G1,\nB,0.2,0.2,2001,G2\nC,0.3,0.15,2002,G1');
  assert.deepEqual(compact(t.studies)[0], ['A',0.1,0.1,null,null]);
  assert.match(t.warnings.join(' | '), /Line 1:[^|]*"G1" is not a number/);
});
test('Codex 236000f1: text in the year column with an empty group field is not made a subgroup (main reading, warned)', () => {
  const r = parse('# label,logOR,SE,year,group\nA,-0.2,0.1,Unknown,\nB,-0.4,0.2,2001,\nC,0.3,0.1,2002,Asia');
  assert.deepEqual(compact(r.studies), [['A',-0.2,0.1,null,null],['B',-0.4,0.2,2001,null],['C',0.3,0.1,2002,'Asia']]);
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0], /^Line 2: 4th field "Unknown" is not a number/);
  // A missing-value token in the year column stays silent, as before.
  assert.deepEqual(parse('A,-0.2,0.1,NA,\nB,-0.4,0.2,2001,\nC,0.3,0.1,2002,Asia').warnings, []);
});
test('round 2: a header after three or more comment lines is still the header', () => {
  const r = parse('# one\n# two\n# three\nlabel, est, se, year\nA,1500,20,0.5\nB,1600,30,0.25');
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(compact(r.studies).map(x => x[3]), [0.5, 0.25]);
});
// 12 Dec: main pooled these as est 2020 / 2019 / 2018, so the reading is kept; each line quotes the cell and names the repair.
test('round 2: "Smith, 2020a" labels are read as on main (est 2020; a negative SE skips its row) and every line is named', () => {
  const r = parse('Smith, 2020a, 0.22, 0.11\nJones, 2019b, -0.31, 0.14\nTrial, 2018c, 0.04, 0.19');
  // Line 2 reads est 2019, SE -0.31, and is skipped for its SE, as on main.
  assert.deepEqual(r.studies.map(s => s.est), [2020, 2018]);
  assert.equal(r.warnings.filter(w => /^Line 2: SE≤0/.test(w)).length, 1);
  assert.equal(r.warnings.filter(w => /^Line \d: estimate "20\d\d[abc]" read as 20\d\d\b/.test(w)).length, 3);
  assert.equal(r.warnings.filter(w => /the estimate looks like a year\. If a comma inside an unquoted label split it, quote the label/.test(w)).length, 3);
});
// Codex/agy review round 3 of #768 (9 Dec 2026): wider rows are refused, not guessed at; a header
// names the columns; a trailing comma is an empty 5th field unless the rows are 4 fields wide.
test('round 3/4: "C,0,0.15,3,G1" is read with or without a header', () => {
  const h = parse('label,est,se,year,group\nA,0.1,0.1\nC,0,0.15,3,G1');
  assert.deepEqual(h.warnings, []);
  assert.deepEqual(compact(h.studies)[1], ['C',0,0.15,3,'G1']);
  assert.deepEqual(compact(parse('A,0.1,0.1\nB,0.2,0.2\nC,0,0.15,3,G1').studies)[2], ['C',0,0.15,3,'G1']);
  // Adding a fractional order AND a group is two fields, not a one-field split: read (round 6).
  assert.deepEqual(compact(parse('A,0.1,0.1\nB,0.2,0.2\nC,0,0.15,4.5,G1').studies)[2], ['C',0,0.15,4.5,'G1']);
  // One field more with a whole-number estimate may be a split label: read as on main, flagged.
  assert.match(parse('A,0.1,0.1\nB,0.2,0.2\nTrial 1, 2, 0.3, 0.1').warnings.join(' '), /Line 3:.*header line/);
});
test('round 3: a trailing comma marks the 5-column layout, so a whole-number 4th field stays a year', () => {
  const r = parse('A,0.1,0.1,3,\nB,0.2,0.2,2,\nC,0.3,0.15,1,');
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(compact(r.studies).map(x => [x[3], x[4]]), [[3,null],[2,null],[1,null]]);
  const h = parse('label,est,se,year,group\nA,0.1,0.1\nC,0.3,0.15,1,');
  assert.deepEqual(compact(h.studies)[1], ['C',0.3,0.15,1,null]);
});
test('round 3: a 6-field row with a fractional estimate under a 5-column header is named (read as on main since the 12 Dec review)', () => {
  const r = parse('label,est,se,year,group\nA,0.1,0.1,2001,G1\nDose 0.5, 2.5,0.3,0.15,2002,G2');
  assert.deepEqual(compact(r.studies), [['A',0.1,0.1,2001,'G1'],['Dose 0.5',2.5,0.3,0.15,'2002']]);
  assert.match(r.warnings.join(' '), /Line 3: 6 fields where the header has 5/);
});
test('round 3: under a group header a trailing comma keeps the group a group', () => {
  const r = parse('label,est,se,group\nA,0.1,0.1,1,\nB,0.2,0.2,2,\nC,0.3,0.15,G3,');
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(compact(r.studies).map(x => [x[3], x[4]]), [[null,'1'],[null,'2'],[null,'G3']]);
});

// Codex/agy review round 4 of #768 (9 Dec 2026). Design change: headerless rows are read by position
// (label, est, se, [year], [group]) at any width up to five; a row is refused only on structural
// evidence of a split label, never for carrying the optional columns. A header names every column it
// uses (synonyms included); a named column the page cannot use is reported, never read as the year.
test('round 4: headerless minority rows may add the optional year and group', () => {
  const r = parse('A,0.1,0.1\nB,0.2,0.2\nC,0.3,0.15,2003,G1');
  assert.deepEqual(compact(r.studies), [['A', 0.1, 0.1, null, null], ['B', 0.2, 0.2, null, null], ['C', 0.3, 0.15, 2003, 'G1']]);
  assert.deepEqual(r.warnings, []);
  const r4 = parse('A,0.1,0.1\nB,0.2,0.2\nC,0.3,0.15,2003');
  assert.deepEqual(compact(r4.studies)[2], ['C', 0.3, 0.15, 2003, null]);
});
test('round 4: stratum / category / arm header columns are the group; yr is the year', () => {
  for (const g of ['stratum', 'Category', 'arm', 'subgroup', 'strata', 'class', 'cluster']) {
    const r = parse(`study,est,se,${g}\nA,0.1,0.1,X\nB,0.2,0.2,Y`);
    assert.deepEqual(r.studies.map(s => [s.year, s.group]), [[null, 'X'], [null, 'Y']], g);
  }
  for (const y of ['yr', 'Year', 'pub_year', 'publication year', 'order']) {
    const r = parse(`study,est,se,${y},group\nA,0.1,0.1,2001,X\nB,0.2,0.2,2002,Y`);
    assert.deepEqual(r.studies.map(s => [s.year, s.group]), [[2001, 'X'], [2002, 'Y']], y);
  }
});
// Superseded by the Codex review of #768 @03e6704d: an unrecognised 4th column is read by position as on main
// (here a short number is the group), with a note naming the column.
test('round 4: an unrecognised header column is reported and read by position as on main', () => {
  const r = parse('study,est,se,dose\nA,0.1,0.1,1\nB,0.2,0.2,2');
  assert.deepEqual(r.studies.map(s => [s.year, s.group]), [[null, '1'], [null, '2']]);
  assert.match(r.warnings.join(' '), /column "dose" is read by position/i);
});
test('round 4: estimates 1000-2100 with fractional orders are read when the rows show no split', () => {
  const r = parse('A,0.1,0.1,1.5,G\nB,1500,30,2.5,G\nC,0.3,0.15,3.5,H');
  assert.deepEqual(compact(r.studies)[1], ['B', 1500, 30, 2.5, 'G']);
  assert.equal(r.studies.length, 3);
  assert.match(r.warnings.join(' '), /Line 2:.*1500.*quote the label/);   // flagged, not refused
});

// Codex/agy review round 6 of #768 (9 Dec 2026).
test('round 6: a trailing comma after a whole-number 4th field is the year (as on main)', () => {
  const r = parse('A,0.1,0.1,G1\nB,0.2,0.2,G2\nC,0.3,0.15,3,');
  assert.deepEqual(compact(r.studies)[2], ['C', 0.3, 0.15, 3, null]);
});
test('round 6: a minority row adding a fractional order and a group is read (as on main)', () => {
  const r = parse('A,0.1,0.1\nB,0.2,0.2\nC,0.3,0.15,4.5,G1');
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(compact(r.studies)[2], ['C', 0.3, 0.15, 4.5, 'G1']);
});
test('round 6: 2,000 Author-Year rows are read and flagged in linear time', () => {
  const text = Array.from({ length: 2000 }, (_, i) => `S${i},2020,0.22,0.11`).join('\n');
  const t0 = performance.now(); const r = parse(text); const dt = performance.now() - t0;
  assert.equal(r.warnings.length, 2000);
  assert.ok(dt < 1000, `${dt} ms`);
});
test('round 6: a header ending in a comma is 3 columns wide, so a split label is named (read as on main since the 12 Dec review)', () => {
  const r = parse('label, est, se,\nSmith, 2020, 0.22, 0.11' + rest);
  assert.equal(r.studies.length, 3);
  assert.match(r.warnings.join(' '), /Line 2: 4 fields where the header has 3/);
});
test('round 6: trailing commas do not hide a split Author-Year row', () => {
  const r = parse('A, 0.1, 0.1, 2001,\nB, 0.2, 0.2, 2002,\nSmith, 2020, 0.22, 0.11, 2019');
  assert.match(r.warnings.join(' '), /Line 3:.*quote the label/);
});
test('round 6/7: a row with a text estimate does not hide the Author-Year warnings on the others', () => {
  const r = parse('Smith, 2020, 0.22, 0.11\nJones, 2019, 0.31, 0.14\nLee, K, 0.04, 0.19');
  assert.match(r.warnings.join(' | '), /Line 1:[^|]*quote the label/);
  assert.match(r.warnings.join(' | '), /Line 2:[^|]*quote the label/);
  assert.match(r.warnings.join(' | '), /Line 3: non-numeric est or SE; row skipped/);
});

// Codex/agy review round 7 of #768 (9 Dec 2026), and the decision made on Mahmood's behalf: stop
// guessing. An ambiguous row keeps main's reading and gets a visible warning naming its line and the
// two repairs (quote the label, add a header line). Only certain evidence refuses the input.
const main = rows => rows.map(s => [s.label, s.est, s.se, s.year, s.group]);
const warnsOn = (r, line) => assert.match(r.warnings.join(' | '), new RegExp(`Line ${line}:[^|]*(quote|header)`));
test('round 7: a short fractional 4th field in a minority row stays the group, as on main', () => {
  const r = parse('A,0.1,0.1\nB,0.2,0.2\nC,0.3,0.15,1.5');
  assert.deepEqual(main(r.studies)[2], ['C', 0.3, 0.15, null, '1.5']);
  assert.equal(r.studies.length, 3);
});
test('round 7: estimates 1000-2100 with fractional orders are read on every row, each row flagged', () => {
  const r = parse('A,1500,20,0.25,G1\nB,1600,30,0.75,G2');
  assert.deepEqual(main(r.studies), [['A', 1500, 20, 0.25, 'G1'], ['B', 1600, 30, 0.75, 'G2']]);
  warnsOn(r, 1); warnsOn(r, 2);
});
test('round 7: a trailing comma makes the 4th field the year, as on main, with a warning', () => {
  const r = parse('A,0.1,0.1,2\nB,0.2,0.2,2,\nC,0.3,0.15,1');
  assert.deepEqual(main(r.studies), [['A', 0.1, 0.1, null, '2'], ['B', 0.2, 0.2, 2, null], ['C', 0.3, 0.15, null, '1']]);
  warnsOn(r, 2);
});
test('round 7: four-character fractional orders are years on every row, as on main', () => {
  const r = parse('A, 0.1, 0.1, 1.25\nB, 0.2, 0.2, 2.25\nC, 0.3, 0.15, 3.25, G1');
  assert.deepEqual(main(r.studies), [['A', 0.1, 0.1, 1.25, null], ['B', 0.2, 0.2, 2.25, null], ['C', 0.3, 0.15, 3.25, 'G1']]);
});
test('round 7: likely split labels that main pools silently now carry a warning on their line', () => {
  const a = parse('A, 0.1, 0.1,\nB, 0.2, 0.2,\nTrial 1, 2, 0.3, 0.1');
  assert.equal(a.studies.length, 3); warnsOn(a, 3);
  const b = parse('A, 0.1, 0.1, 2001,\nB, 0.2, 0.2, 2002,\nSmith, 2020, 0.22, 0.11, 2019');
  assert.equal(b.studies.length, 3); warnsOn(b, 3);
  const c = parse('Smith "Jr", 2020, 0.22, 0.11' + rest);   // an internal quote no longer switches the checks off
  assert.equal(c.studies.length, 3); warnsOn(c, 1);
});

// Codex/agy review round 8 of #768 (9 Dec 2026).
test('round 8: a missing-value estimate (NA, NR, ".", "-") skips its row as on main, never refuses the input', () => {
  for (const na of ['NA', 'NR', '.', '-', 'n/a']) {
    const r5 = parse(`Study A, 0.20, 0.10, 2015, G1\nStudy B, ${na}, 0.12, 2016, G2\nStudy C, 0.30, 0.15, 2017, G1`);
    assert.deepEqual(r5.studies.map(s => s.label), ['Study A', 'Study C'], na);
    assert.match(r5.warnings.join(' '), /Line 2: non-numeric est or SE/);
    assert.doesNotMatch(r5.warnings.join(' '), /refused/);
    const r4 = parse(`Study A, 0.20, 0.10, 2015\nStudy B, ${na}, 0.12, 2016\nStudy C, 0.30, 0.15, 2017`);
    assert.equal(r4.studies.length, 2, na);
  }
});
test('round 8: an estimate that is a calendar year is flagged whatever the 4th field holds', () => {
  const r = parse('Smith,2020,0.22,1\nJones,2019,0.31,2');
  assert.equal(r.studies.length, 2);
  assert.match(r.warnings.join(' | '), /Line 1:[^|]*quote the label/);
  assert.match(r.warnings.join(' | '), /Line 2:[^|]*quote the label/);
});

// CI (shared-tests) on the round-7 build: a bad value in the estimate column refused the whole input.
test('round 8: a bad estimate value skips only its row, as on main (validate-cumulative-subgroup live)', () => {
  const r = parse('# fixture rows\n"Trial, A", -0.2, 0.1, 2001, "Low, risk"\nB, -0.3, 0.12, 2002, High\nC, x, 0.1, 2003, High\nD, -0.1, 0.09, 2004,\nE, -0.4, 0.2, 2005, High\nF, -0.25, 0.11, 2006, "Low, risk"');
  assert.equal(r.studies.length, 5);
  assert.match(r.warnings.join(' '), /Line 4: non-numeric est or SE/);
  assert.doesNotMatch(r.warnings.join(' '), /refused/);
});

// Codex/agy review round 9 of #768 (9 Dec 2026).
test('round 9: a first study with missing est and SE is a skipped study, not a header', () => {
  const a = parse('A,NA,NA\nB,0.2,0.1,2002,G2\nC,0.3,0.1,2001,G1');
  assert.deepEqual(compact(a.studies), [['B', 0.2, 0.1, 2002, 'G2'], ['C', 0.3, 0.1, 2001, 'G1']]);
  assert.match(a.warnings.join(' '), /Line 1: non-numeric est or SE/);
  const b = parse('A,NA,NA,,G1\nB,0.2,0.1,2002,G2\nC,0.3,0.1,2001,G1');
  assert.deepEqual(compact(b.studies), [['B', 0.2, 0.1, 2002, 'G2'], ['C', 0.3, 0.1, 2001, 'G1']]);
  const c = parse('Study A, NA, NA, G1\nStudy B, 0.20, 0.10, G2\nStudy C, 0.30, 0.15, G1');
  assert.deepEqual(c.studies.map(s => s.group), ['G2', 'G1']);
});
test('round 9: a missing-value year never becomes a subgroup name', () => {
  const r = parse('A, 0.1, 0.1, 2015, G1\nB, 0.2, 0.2, NA,\nC, 0.3, 0.15, 2017, G1');
  assert.deepEqual(compact(r.studies)[1], ['B', 0.2, 0.2, null, null]);
});
// 12 Dec: main read 1 and 2019 here, so the reading is kept and the lines are named (round 9 dropped these years).
test('round 9: a year cell with trailing characters ("1st", "2019x2") is read as on main and named', () => {
  const r = parse('A, 0.1, 0.1, 1st, G1\nB, 0.2, 0.2, 2019x2, G2');
  assert.deepEqual(r.studies.map(s => s.year), [1, 2019]);
  assert.equal(r.warnings.filter(w => /^Line [12]: year "(1st|2019x2)" is read as (1|2019)\b/.test(w)).length, 2);
});
test('round 9 replay: "1994a"/"1994b" same-year suffixes read as 1994, as the R-pinned corpus does', () => {
  const r = parse('A, 0.1, 0.1, 1994a, G1\nB, 0.2, 0.2, 1994b, G2\nC, 0.3, 0.1, 1990');
  assert.deepEqual(r.studies.map(s => [s.year, s.group]), [[1994, 'G1'], [1994, 'G2'], [1990, null]]);
  const four = parse('A, 0.1, 0.1, 1981a\nB, 0.2, 0.2, 1982');
  assert.deepEqual(four.studies.map(s => [s.year, s.group]), [[1981, null], [1982, null]]);
});
test('round 9: grp and sub_group / sub-group header columns are the group', () => {
  for (const g of ['grp', 'sub_group', 'sub-group']) {
    const r = parse(`study,est,se,${g}\nA,0.1,0.1,X\nB,0.2,0.2,Y`);
    assert.deepEqual(r.studies.map(s => s.group), ['X', 'Y'], g);
  }
});

test('Codex 508614b5: group labels are kept as written, missing-value words included (main reading)', () => {
  const r = parse('A,0.1,0.1,NA\nB,0.2,0.1,EU\nC,0.3,0.1,None');
  assert.deepEqual(r.studies.map(s => s.group), ['NA', 'EU', 'None']);
  assert.deepEqual(r.warnings, []);
  const q = parse('A,0.1,0.1,2015,"NA"\nB,0.2,0.1,2016,EU');
  assert.deepEqual(q.studies.map(s => s.group), ['NA', 'EU']);
  const h = parse('study,est,se,group\nA,0.1,0.1,NA\nB,0.2,0.1,EU');
  assert.deepEqual(h.studies.map(s => s.group), ['NA', 'EU']);
});

test('Codex 856d86f9: a header does not hide the warning for a comma-shifted label', () => {
  const r = parse('label,est,se,year,group\nSmith,2020,0.22,0.11\nJones,-0.31,0.14,2019,G1\nTrial,0.04,0.19,2021,G2');
  assert.equal(r.studies.length, 3);                       // main's reading is kept
  assert.match(r.warnings.join(' | '), /Line 2: read as est 2020, SE 0\.22, 4th field 0\.11; the estimate looks like a year\. If a comma inside an unquoted label split it, quote the label, e\.g\. "Smith, 2020"/);
  // quoting the label is the repair and gives no warning
  const q = parse('label,est,se,year,group\n"Smith,2020",0.22,0.11\nJones,-0.31,0.14,2019,G1\nTrial,0.04,0.19,2021,G2');
  assert.deepEqual(compact(q.studies)[0], ['Smith,2020', 0.22, 0.11, null, null]);
  assert.deepEqual(q.warnings, []);
  // an ordinary headed input stays silent
  assert.deepEqual(parse('label,est,se,year,group\nA,0.1,0.1,2015,G1\nB,0.2,0.1,2016,G2').warnings, []);
});

test('Codex/agy f08b581e: a trailing comma under a header does not hide the shifted-label warning', () => {
  const rest = '\nJones,-0.31,0.14,2019,G1\nTrial,0.04,0.19,2021,G2';
  for (const row of ['Smith,2020,0.22,0.11,', 'Smith,2020,0.22,0.11', 'Smith,2020,0.22,0.11,,'])
    for (const head of ['label,est,se,year,group', 'label,est,se,year,group,']) {
      const r = parse(head + '\n' + row + rest);
      assert.ok(r.warnings.some(w => /^Line 2:/.test(w) && /quote the label/.test(w)), head + ' / ' + row + ': ' + JSON.stringify(r.warnings));
    }
  // control: a full-width row is read by its column names without a warning
  assert.equal(parse('label,est,se,year,group\nSmith,2020,0.22,2001,G1' + rest).warnings.length, 0);
});

test('Codex f08b581e: a bad first study is skipped, not taken for a header that refuses the rest', () => {
  const rest = '\nB,0.2,0.1,2002,G2\nC,0.3,0.1,2001,G1';
  for (const first of ['A,unknown,unknown', 'Trial,unclear,unclear', 'A,pending,not stated,TBC', 'A,no effect,see text']) {
    const r = parse(first + rest);
    assert.equal(r.studies.length, 2, first + ': ' + JSON.stringify(r.warnings));
    assert.ok(r.warnings.some(w => /^Line 1: non-numeric est or SE/.test(w)));
  }
  // control: column names are still a header, so the named columns are used and nothing is reported
  for (const head of ['label,est,se,year,group', 'study,yi,sei,year,group', 'Author,logOR,SE(logOR),Year,Group', 'trial,hr,standard error,yr,arm',
    'Name,Effect size,Std. Error,year,subgroup', 'id,TE,seTE,year,stratum', 'x,log(RR),s.e.,order,cat', 'study,SMD,StdErr,pub year,moderator']) {
    const r = parse(head + rest);
    assert.equal(r.studies.length, 2, head);
    assert.ok(!r.warnings.some(w => /^Line 1/.test(w)), head + ': ' + JSON.stringify(r.warnings));
    assert.equal(r.studies[0].group, 'G2', head);
  }
});
// Codex review of #768 @47f28424: main reads the 5th column as the group by position, so a header naming it
// "Region" worked on main (two groups); requiring a group-like name dropped every group.
test('a 5th header column with another name is still the group by position, as on main, with a note', () => {
  const r = parse('Study,logOR,SE,Year,Region\nA,-0.2,0.1,2001,Europe\nB,-0.4,0.2,2002,Europe\nC,0.3,0.1,2003,Asia');
  assert.deepEqual(compact(r.studies), [['A', -0.2, 0.1, 2001, 'Europe'], ['B', -0.4, 0.2, 2002, 'Europe'], ['C', 0.3, 0.1, 2003, 'Asia']]);
  assert.doesNotMatch(r.warnings.join(' '), /"Region" is not used/);
  assert.match(r.warnings.join(' '), /"Region" is read as the group/);
  // a named group column elsewhere keeps the 5th column unused, as before
  const g = parse('Study,est,se,group,Region\nA,-0.2,0.1,X,Europe\nB,-0.4,0.2,Y,Asia');
  assert.deepEqual(g.studies.map(s => s.group), ['X', 'Y']);
  assert.match(g.warnings.join(' '), /"Region" is not used/);
});

// Codex review of #768 @03e6704d: main reads the 4th and 5th columns by position whatever the header calls them.
// "Study,logOR,SE,Region" gave two groups on main (Europe -0.24, Asia 0.30, Q = 16.2 per meta::metagen) and
// "Year of publication" ordered the cumulative analysis on main; an unrecognised name dropped both.
test('an unrecognised 4th header column keeps main\'s positional reading, with a note naming it', () => {
  const r = parse('Study,logOR,SE,Region\nA,-0.2,0.1,Europe\nB,-0.4,0.2,Europe\nC,0.3,0.1,Asia');
  assert.deepEqual(compact(r.studies), [['A', -0.2, 0.1, null, 'Europe'], ['B', -0.4, 0.2, null, 'Europe'], ['C', 0.3, 0.1, null, 'Asia']]);
  assert.match(r.warnings.join(' '), /"Region" is read by position/);
  const y = parse('Study,logOR,SE,Year of publication,Region\nA,-0.2,0.1,2003,Europe\nB,-0.4,0.2,2001,Europe\nC,0.3,0.1,2002,Asia');
  assert.deepEqual(compact(y.studies), [['A', -0.2, 0.1, 2003, 'Europe'], ['B', -0.4, 0.2, 2001, 'Europe'], ['C', 0.3, 0.1, 2002, 'Asia']]);
  assert.match(y.warnings.join(' '), /"Year of publication" is read by position as the year/);
  // a 4-column header with a 4+ character number in the 4th column is the year, as on main
  const d = parse('study,est,se,dose\nA,0.1,0.1,1\nB,0.2,0.2,2000');
  assert.deepEqual(d.studies.map(s => [s.year, s.group]), [[null, '1'], [2000, null]]);
});

// Codex review of #768 @23ece2ac: a spreadsheet paste can leave the 4th header cell blank. Main reads the 4th
// column as the year by position (cumulative order B, C, A; step 2 = -0.028571 per metafor::rma); the blank
// name dropped every year with no note.
test('a blank 4th header cell before a 5th column is still the year by position, with a note', () => {
  const r = parse('Study,logOR,SE,,Region\nA,-0.2,0.1,2003,Europe\nB,-0.4,0.2,2001,Europe\nC,0.3,0.1,2002,Asia');
  assert.deepEqual(compact(r.studies), [['A', -0.2, 0.1, 2003, 'Europe'], ['B', -0.4, 0.2, 2001, 'Europe'], ['C', 0.3, 0.1, 2002, 'Asia']]);
  assert.match(r.warnings.join(' '), /unnamed 4th header column is read by position as the year/i);
  // a year named elsewhere keeps the blank column unused, and says so
  const g = parse('Study,est,se,,year\nA,-0.2,0.1,7,2003\nB,-0.4,0.2,8,2001');
  assert.deepEqual(g.studies.map(s => s.year), [2003, 2001]);
  assert.match(g.warnings.join(' '), /unnamed 4th header column is not used/i);
});
