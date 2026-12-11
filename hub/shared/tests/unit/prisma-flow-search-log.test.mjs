// prisma-flow: the search log summed "MEDLINE, 1,245" as 1 record (the thousands comma split the count), and
// dropped lines it could not read ("Web of Science, Core Collection, 900", "Embase, about 1800") without a word.
// The page's own inline script runs in a vm with a minimal DOM; expected totals are worked by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const HTML = fs.readFileSync(path.join(ROOT, 'prisma-flow/index.html'), 'utf8');

function open() {
  const els = {};
  const mk = (type) => ({ type, value: type === 'number' ? '0' : '', innerHTML: '', on: {}, classList: { add() {}, remove() {} },
    addEventListener(t, f) { this.on[t] = f; } });
  const num = new Set(['f-db', 'f-reg', 'f-removed', 'f-screened', 'f-excluded-screen', 'f-sought', 'f-not-retrieved', 'f-assessed', 'f-excluded-eligible', 'f-studies', 'f-reports']);
  const el = (id) => (els[id] ||= mk(num.has(id) ? 'number' : 'text'));
  const ctx = vm.createContext({ document: { getElementById: el }, window: {}, console, setTimeout() {},
    localStorage: { getItem: () => null, setItem() {} } });
  vm.runInContext(HTML.match(/<script>([\s\S]*?)<\/script>\s*<script src/)[1], ctx);
  return (log) => {
    el('f-search-log').value = log; el('f-search-log').on.input();
    return { db: el('f-db').value, reg: el('f-reg').value, warn: el('warn-banner').innerHTML, svg: el('svg-host').innerHTML };
  };
}

test('the placeholder example sums as before', () => {
  const r = open()('MEDLINE, 1245\nEmbase, 1832\nCochrane CENTRAL, 442\nClinicalTrials.gov, 187, register');
  assert.deepEqual([r.db, r.reg], ['3519', '187']);
  assert.doesNotMatch(r.warn, /Search log/);
});

test('a name with a comma and a typed type word still sum', () => {
  const r = open()('Web of Science, Core Collection, 900\nWHO ICTRP, 60, registers\nEmbase, 100, Database');
  assert.deepEqual([r.db, r.reg], ['1000', '60']);
});

for (const [what, line] of [
  ['a thousands separator', 'MEDLINE, 1,245'],
  ['a count that is not a whole number', 'Embase, about 1800'],
  ['a missing count', 'Embase'],
  ['an unknown source type', 'Google Scholar, 200, website'],
]) test(what + ' is named and the totals are left empty, not summed wrong', () => {
  const r = open()('CENTRAL, 442\n' + line);
  assert.deepEqual([r.db, r.reg], ['', '']);
  assert.match(r.warn, /Search log line 2/);
  assert.match(r.svg, /Databases \(n = 0\)/);
});
