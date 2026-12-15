// Truthcert1 CSV import against main's importer (review of #926, round 2). Same property as Pairwise AI's
// (b12-pairwiseai-csv-import): main's importer is the baseline; each column is found by its own name, a field without
// one is read by its place (study 0, events T 1, N T 2, events C 3, N C 4), and the study comes from column 0. For every
// header of five names (all orders) from study, trial, name, ai, bi, ci, di, n1, n2, n1i, n2i, events_t, n_t, events_c,
// n_c and the unknown names x, notes, patients, year (plus 50,000 seeded six-name headers in random case with some cells
// that are not counts, and 20,000 with a CI column holding a range) the page reads each header as main did, except where
// main misread it: the oracle is main's importer with one justified rule per misread (MAIN_MISREADS).
// Round 3: a column named ci made bi the non-events, so `Study,ai,n1,bi,n2,CI` with 0.2-0.9 in CI lost its control
// events. metafor's cells are read only when ai, bi, ci and di all hold counts and no totals are given, and a 2x2 cell
// that is not a whole number is never read as a count: the row is left out and named.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { checkImporter, mainImport, MAIN_MISREADS } from './helpers/pairwise-csv-baseline.mjs';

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
vm.runInContext(fn(SRC, 'pairwiseCsvColumns') + '\n' + ROWS, c);
const FIELDS = ['name', 'events_t', 'n_t', 'events_c', 'n_c'];
const read = text => { const p = c.pairwiseCsvRows(text); return p && JSON.parse(JSON.stringify({ ...p, rows: p.rows.map(r => Object.fromEntries(FIELDS.map(f => [f, r[f]]))) })); };

test('the import handler reads the file with pairwiseCsvRows', () => {
  assert.equal((SRC.match(/pairwiseCsvRows\(/g) || []).length, 2);   // the definition and the handler
  assert.doesNotMatch(SRC, /e\.includes\("n"\) ?&& ?e\.includes\("t"\)/, 'the old substring rule is still there');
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
  // most headers read as main did (255,576 of 1,465,360 with round 3's sample; a reading of ci as metafor's control
  // events where main read place 3 is one of the listed misreads, so fewer are equal than in round 2)
  assert.ok(r.equal > 250000, String(r.equal));
});

test('a CI column is not a count, and does not turn bi into non-events (review of #906, round 3)', () => {
  for (const ci of ['CI', 'Ci', 'ci']) {
    const t = `Study,ai,n1,bi,n2,${ci}\nA,10,100,20,110,0.2-0.9`;
    assert.deepEqual(read(t).rows, [{ name: 'A', events_t: 10, n_t: 100, events_c: 20, n_c: 110 }], ci);
    assert.deepEqual(read(t).rows, mainImport(t).rows, ci);
  }
  assert.deepEqual(read('Study,ai,bi,ci,di\nA,1,9,0.2-0.9,8').rows, mainImport('Study,ai,bi,ci,di\nA,1,9,0.2-0.9,8').rows);
  assert.deepEqual(read('study,ai,bi,ci,di,n1,n2\nA,1,2,3,4,10,20').rows, [{ name: 'A', events_t: 1, n_t: 10, events_c: 2, n_c: 20 }]);
  assert.deepEqual(read('Study,AI,Bi,CI,dI\nA,1,9,2,8').rows, [{ name: 'A', events_t: 1, n_t: 10, events_c: 2, n_c: 10 }]);
  const p = read('study,events_t,n_t,events_c,n_c\nA,1,10,2-3,20\nB,1,10,2,20\nC,1,12.5,2,20');
  assert.deepEqual(p.rows.map(r => r.name), ['B']);
  assert.deepEqual(p.skipped, ['A', 'C']);
  // the handler names the rows it left out
  assert.match(SRC, /Left out \$\{n\.skipped\.length\} row\(s\) with a count that is not a whole number: \$\{n\.skipped\.join\(", "\)\}/);
});

test('the check fails on the round-2 resolver, which read a CI column as metafor\'s ci (control)', () => {
  // 1dfb8159: cells = low.includes("ci")
  const old = vm.createContext({});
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
}` + '\n' + ROWS, old);
  const readOld = text => { const p = old.pairwiseCsvRows(text); return p && JSON.parse(JSON.stringify({ ...p, rows: p.rows.map(r => Object.fromEntries(FIELDS.map(f => [f, r[f]]))) })); };
  const r = checkImporter(readOld, { sample6: 0, sampleCi: 3000 });
  assert.ok(r.bad.some(b => /(^|,)(CI|Ci|ci)(,|:)/.test(b)), r.bad.slice(0, 3).join('\n'));
  // it read the range in CI as the control events, so the row did not import as main imported it
  const t = 'Study,ai,n1,bi,n2,CI\nA,10,100,20,110,0.2-0.9';
  assert.notDeepEqual(readOld(t).rows, mainImport(t).rows);
});
