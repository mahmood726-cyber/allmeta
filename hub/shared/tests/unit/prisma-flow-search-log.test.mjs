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
  const saved = [], blobs = [], alerts = [];
  const ctx = vm.createContext({ document: { getElementById: el, createElement: () => Object.assign(mk('a'), { click() {} }), body: { appendChild() {}, removeChild() {} } },
    window: {}, console, setTimeout() {}, alert: (m) => alerts.push(m), Blob: function (p) { blobs.push(String(p[0])); },
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    localStorage: { getItem: () => null, setItem: (k, v) => saved.push(v) } });
  vm.runInContext(HTML.match(/<script>([\s\S]*?)<\/script>\s*<script src/)[1], ctx);
  return (log) => {
    const before = saved.length, nb = blobs.length;
    el('f-search-log').value = log; el('f-search-log').on.input();
    return { el, newSaves: () => saved.length - before, newBlobs: () => blobs.length - nb, db: el('f-db').value, reg: el('f-reg').value, warn: el('warn-banner').innerHTML, svg: el('svg-host').innerHTML,
      saved, blobs, alerts, click: (id) => el(id).on.click() };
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
  ['a count that is not a whole number', 'Embase, about 1800'],
  ['a missing count', 'Embase'],
  ['an unknown source type', 'Google Scholar, 200, website'],
  ['a decimal-comma count', 'MEDLINE, 1245,0'],
  ['a decimal-comma count (12,5)', 'MEDLINE, 12,5'],
]) test(what + ' is named, the totals are left empty, and no diagram or export shows 0', () => {
  const r = open()('CENTRAL, 442\n' + line);
  assert.deepEqual([r.db, r.reg], ['', '']);
  assert.match(r.warn, /Search log line 2/);
  assert.doesNotMatch(r.svg, /Databases \(n = /);
  assert.equal(r.newSaves(), 0, 'no zero totals autosaved');
  for (const b of ['btn-svg', 'btn-json']) r.click(b);
  assert.equal(r.newBlobs(), 0, 'no export');
  assert.equal(r.alerts.length, 2);
});

test('a thousands separator is read as one number (1,245 = 1245) and the line is named', () => {
  const r = open()('CENTRAL, 442\nMEDLINE, 1,245\nEmbase, 12,345,678\nClinicalTrials.gov, 1,187, register');
  assert.deepEqual([r.db, r.reg], [String(442 + 1245 + 12345678), '1187']);
  assert.match(r.warn, /Search log line 2[^]*1245/);
  assert.match(r.svg, /Databases \(n = 12,347,365\)/);
});

test('after the log is corrected the diagram and export come back', () => {
  const run = open();
  run('CENTRAL, 442\nMEDLINE, 1245,0');
  const r = run('CENTRAL, 442\nMEDLINE, 1245');
  assert.deepEqual([r.db, r.reg], ['1687', '0']);
  assert.match(r.svg, /Databases \(n = 1,687\)/);
  r.click('btn-json');
  assert.equal(r.newBlobs(), 1);
  assert.match(r.blobs[r.blobs.length - 1], /1687/);
});

test('a cleared count of included studies or reports is drawn as not entered, never as 0', () => {
  const page = open(), r = page('MEDLINE, 383');
  for (const [id, v] of [['f-screened', '383'], ['f-assessed', '383'], ['f-excluded-eligible', '283'], ['f-studies', '100'], ['f-reports', '']]) r.el(id).value = v;
  const svg = page('MEDLINE, 383').svg;
  assert.match(svg, /included in review \(n = 100\)/);
  assert.match(svg, /included studies \(n not entered\)/);
  r.el('f-reports').value = '0';
  assert.match(page('MEDLINE, 383').svg, /included studies \(n = 0\)/);
});
