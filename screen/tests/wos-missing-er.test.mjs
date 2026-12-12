// Run from the repository root: node --test screen/tests/wos-missing-er.test.mjs
// A Web of Science file that lacks one ER inside it (an edited or combined export) must not lose
// the study before the missing ER: a new "PT" line starts a new record and the open one is kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    function clean('), end = html.indexOf('    function addRecords(');
assert.ok(start > 0 && end > start, 'import markers');
const ctx = vm.createContext({});
vm.runInContext('var LS_KEY = "screen-v1"; var W = { normalize: function (rec) { return rec; } };\n' + html.slice(start, end) + '\nthis.detectAndParse = detectAndParse;', ctx);

test('a missing ER between two WoS records keeps both records', () => {
  const recs = ctx.detectAndParse('FN Clarivate Analytics Web of Science\nVR 1.0\nPT J\nTI A trial\nPY 2020\nPT J\nTI B trial\nPY 2021\nER\nEF\n', 'savedrecs.txt');
  assert.deepEqual([...recs.map(r => r.title + ' ' + r.year)], ['A trial 2020', 'B trial 2021']);
});

test('control: a well-formed file reads the same, and a file cut off inside its last record is still refused', () => {
  const ok = ctx.detectAndParse('FN Clarivate Analytics Web of Science\nVR 1.0\nPT J\nTI A trial\nPY 2020\nER\nPT J\nTI B trial\nPY 2021\nER\nEF\n', 'savedrecs.txt');
  assert.deepEqual([...ok.map(r => r.title + ' ' + r.year)], ['A trial 2020', 'B trial 2021']);
  assert.throws(() => ctx.detectAndParse('FN Clarivate Analytics Web of Science\nVR 1.0\nPT J\nTI A trial\nPY 2020\nER\nPT J\nTI B trial\nPY 2021\n', 'savedrecs.txt'), /line 7/);
});
