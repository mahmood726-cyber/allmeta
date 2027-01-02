// Extract's own "Export CSV" holds extracted effects, not abstracts. Importing it back into Extract
// used to create records with nothing to extract, so the effects were dropped without a word.
// The import now refuses that file with a message. Pure source test (no browser needed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../../../extract/index.html', import.meta.url), 'utf8');
const header = JSON.parse(src.match(/function exportCSV\(\) \{\s*var header = (\[[^\]]*\])/)[1]);
const guard = src.match(/rd\.onload = function \(\) \{ try \{ if \(restoreExport\(String\(rd\.result\)\)\) return; if \((\/.*?\/i)\.test\(/);

test('the guard exists and recognises the header Extract itself exports', () => {
  assert.ok(guard, 'guard missing in onFile');
  const re = eval(guard[1]);
  assert.ok(re.test(header.join(',')));
  assert.ok(re.test('\uFEFF' + header.map(h => '"' + h + '"').join(',')));
});

test('an ordinary citation CSV is not caught by the guard', () => {
  const re = eval(guard[1]);
  assert.ok(!re.test('title,authors,year,abstract,doi'));
  assert.ok(!re.test('id,title,year,abstract'));
});

test('the refusal says where the effects can go', () => {
  assert.match(src, /Extract's own results table/);
  assert.match(src, /Analyse my data/);
});
