// Input sweep r7: prisma-screen read tab- or semicolon-separated records (what a spreadsheet pastes or European Excel saves) as ONE field:
// the whole line became the id, no title, no decision, and the record was still counted as identified.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const html = readFileSync(resolve(fileURLToPath(new URL('../../../../prisma-screen/', import.meta.url)), 'index.html'), 'utf8');
function cut(name) { const i = html.indexOf('function ' + name + '('); let d = 0, j = html.indexOf('{', i); for (let k = j; k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) return html.slice(i, k + 1); } }
const ctx = vm.createContext({});
vm.runInContext('const TAGS=["","include","exclude","duplicate","maybe"];' + ['csvFields', 'normTag', 'normStage', 'parseRecords'].map(cut).join('\n') + ';this.parseRecords=parseRecords;', ctx);
const P = (t) => ctx.parseRecords(t);
test('tab-separated records (pasted from a spreadsheet) are read field by field, and the delimiter is stated', () => {
  const r = P('id\ttitle\ttag1\ttag2\tstage\nR1\tPaper one\tinclude\tinclude\ttitle_abstract\nR2\tPaper two\texclude\texclude\ttitle_abstract');
  assert.equal(r.warnings.length, 0); assert.equal(r.records.length, 2);
  assert.deepEqual([r.records[0].id, r.records[0].title, r.records[0].tag1, r.records[0].stage], ['R1', 'Paper one', 'include', 'title_abstract']);
  assert.match(r.notes[0], /separated by tabs/);
});
test('semicolon-separated records are read, and a title may contain a comma', () => {
  const r = P('R1;Smith, J. A trial;include;include;full_text\nR2;Other;exclude;;title_abstract');
  assert.equal(r.records.length, 2); assert.equal(r.records[0].title, 'Smith, J. A trial'); assert.match(r.notes[0], /semicolons/);
});
test('a line with one field is refused and named, never counted as a record', () => {
  const r = P('R1,Paper one,include,include,title_abstract\nthis is not a record');
  assert.equal(r.records.length, 1); assert.match(r.warnings[0], /Line 2: one field only/);
});
test('comma-separated records are unchanged and give no note', () => {
  const r = P('R1,Paper one,include,include,title_abstract\nR2,"Smith, J. A trial",include,,full_text');
  assert.equal(r.records.length, 2); assert.equal(r.notes.length, 0); assert.equal(r.warnings.length, 0);
});
