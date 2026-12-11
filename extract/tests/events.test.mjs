// Run from the repository root: node --test extract/tests/events-and-minus.test.mjs
// (1) Event counts "n/N" feed the arm-level NMA bus (the first two pairs become the two
// arms), so month/year dates and combination doses must not be read as events.
// The Unicode minus in effects is handled separately by draft PR #942.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    function num(s)');
const end = html.indexOf('    // ---- risk-of-bias');
assert.ok(start > 0 && end > start, 'extractor markers');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.extractEvents = extractEvents; this.extractEffects = extractEffects;', ctx);
const plain = x => JSON.parse(JSON.stringify(x));

test('dates and doses are not event counts', () => {
  const ev = plain(ctx.extractEvents('Patients enrolled between 03/2015 and 12/2019 received oxycodone/paracetamol 5/325 mg. ' +
    'Deaths occurred in 12/150 vs 20/148 patients; blood pressure 120/80 mmHg.'));
  assert.deepEqual(ev, [{ events: 12, total: 150 }, { events: 20, total: 148 }]);
});

test('control: ordinary event counts, including a total that looks like a year, are kept', () => {
  assert.deepEqual(plain(ctx.extractEvents('Events: 45/2012 in the treatment arm and 60/2010 in the control arm.')),
    [{ events: 45, total: 2012 }, { events: 60, total: 2010 }]);
});
