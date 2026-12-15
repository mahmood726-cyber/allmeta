// Truthcert1 CSV import against main's importer (review of #926, round 2). Same property as Pairwise AI's
// (b12-pairwiseai-csv-import): main's importer is the baseline; each column is found by its own name, a field without
// one is read by its place (study 0, events T 1, N T 2, events C 3, N C 4), and the study comes from column 0. For every
// header of five names (all orders) from study, trial, name, ai, bi, ci, di, n1, n2, n1i, n2i, events_t, n_t, events_c,
// n_c and the unknown names x, notes, patients, year (plus 50,000 seeded six-name headers) the page reads each header
// as the test's table of meanings says, and differs from main only in the classes listed in MAIN_MISREADS.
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
vm.runInContext(fn(SRC, 'pairwiseCsvColumns') + '\n' + fn(SRC, 'pairwiseCsvRows'), c);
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
  assert.equal(r.n, 1395360 + 50000);
  assert.deepEqual([...r.classes.keys()].sort(), [...MAIN_MISREADS].sort());
  assert.ok(r.equal > 290000, String(r.equal));
});
