// Truthcert1 CSV import, continuous / generic / HR / proportion files (break test of #926, 17 Dec 2026).
// A file saved by a spreadsheet in a decimal-comma locale separates fields with ";" (or a tab) and writes 12,4 for
// 12.4. The importer read every such cell as blank: "Imported 2 studies" with no means, SDs, yi or vi in the table.
// In a file whose separator is ";" or a tab, a cell of digits with one comma is now read as a decimal number; in a
// comma-separated file nothing changes (a quoted "1,234" stays unread, as before). The 2x2 (binary) path, whose cells
// are counts, is not touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.TC1_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../Truthcert1');
const SRC = fs.readFileSync(path.join(ROOT, 'app.min.js'), 'utf8');
function fn(s, name) {
  const i = s.indexOf(`function ${name}(`);
  if (i < 0) return '';
  for (let d = 0, j = s.indexOf('{', s.indexOf(')', i)); j < s.length; j++) {
    if (s[j] === '{') d++;
    else if (s[j] === '}' && --d === 0) return s.slice(i, j + 1);
  }
  return '';
}
const c = vm.createContext({});
vm.runInContext(['schemaFromHeader', 'pairwiseCsvRow', 'pairwiseCsvCount', 'pairwiseCsvRows'].map(n => fn(SRC, n)).join('\n'), c);
const read = (text, keys) => JSON.parse(JSON.stringify(c.pairwiseCsvRows(text))).rows.map(r => keys.map(k => r[k]));

const CONT = ['name', 'mean_t', 'sd_t', 'n_t', 'mean_c', 'sd_c', 'n_c'];
const WANT = [['A', 12.4, 4.1, 30, 15.2, 4.8, 32], ['B', -10.1, 3.3, 55, 11, 3.9, 50]];

test('a decimal-point file is read as before', () => {
  assert.deepEqual(read('study,mean_t,sd_t,n_t,mean_c,sd_c,n_c\nA,12.4,4.1,30,15.2,4.8,32\nB,-10.1,3.3,55,11.0,3.9,50', CONT), WANT);
  assert.deepEqual(read('study;mean_t;sd_t;n_t;mean_c;sd_c;n_c\nA;12.4;4.1;30;15.2;4.8;32\nB;-10.1;3.3;55;11.0;3.9;50', CONT), WANT);
});

test('a semicolon file with decimal commas gives the same numbers', () => {
  assert.deepEqual(read('study;mean_t;sd_t;n_t;mean_c;sd_c;n_c\nA;12,4;4,1;30;15,2;4,8;32\nB;-10,1;3,3;55;11,0;3,9;50', CONT), WANT);
});

test('a tab-separated file with decimal commas gives the same numbers', () => {
  assert.deepEqual(read('study\tmean_t\tsd_t\tn_t\tmean_c\tsd_c\tn_c\nA\t12,4\t4,1\t30\t15,2\t4,8\t32\nB\t-10,1\t3,3\t55\t11,0\t3,9\t50', CONT), WANT);
});

test('generic, hazard ratio and proportion files with decimal commas', () => {
  assert.deepEqual(read('study;yi;vi\nA;0,31;0,04\nB;-0,12;9e-2', ['name', 'yi', 'vi']), [['A', 0.31, 0.04], ['B', -0.12, 0.09]]);
  assert.deepEqual(read('study;hr;ci_lower;ci_upper\nA;0,72;0,55;0,94', ['name', 'hr', 'ci_lower', 'ci_upper']), [['A', 0.72, 0.55, 0.94]]);
  assert.deepEqual(read('study;events;n\nA;5;50', ['name', 'events', 'n']), [['A', 5, 50]]);
});

test('what is not one decimal number stays blank, so the row is reported as left out', () => {
  // two commas, a thousands group with a decimal point, text
  assert.deepEqual(read('study;yi;vi\nA;1,234,5;0,04\nB;1.234,5;0,09\nC;abc;0,01', ['name', 'yi', 'vi']), [['A', '', 0.04], ['B', '', 0.09], ['C', '', 0.01]]);
  // in a comma-separated file a quoted "1,5" is not reinterpreted
  assert.deepEqual(read('study,yi,vi\nA,"1,5",0.04', ['name', 'yi', 'vi']), [['A', '', 0.04]]);
});
