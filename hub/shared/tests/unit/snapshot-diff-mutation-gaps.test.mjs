// Regression gaps identified by the draft's mutation testing of shared/snapshot-diff.js.
// Adapted to the current baseline-A percentage and ten-significant-digit formatting rules.
// These fixtures are synthetic; for nonzero A, relative delta = (b - a) / |a|.
// Run: node --test hub/shared/tests/unit/snapshot-diff-mutation-gaps.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const D = require('../../../../shared/snapshot-diff.js');

const byPath = (list, p) => list.find(c => c.path === p);

test('diff: keys present on one side only are reported as added / removed', () => {
  const d = D.diffJson({ tau2: 0.05, note: 'x' }, { tau2: 0.05, k: 7 });
  assert.deepEqual(d.fields.map(c => [c.path, c.kind]).sort(), [['k', 'added'], ['note', 'removed']]);
  assert.equal(byPath(d.fields, 'k').after, 7);
  assert.equal(byPath(d.fields, 'note').before, 'x');
  assert.equal(d.provenance.length, 0);
});

test('diff: numeric change carries abs, rel and relPct = 100 * rel exactly', () => {
  // 1 -> 3: abs = 2, rel = 2 / |1| = 2, relPct = 200.
  const c = byPath(D.diffJson({ effect: 1 }, { effect: 3 }).fields, 'effect');
  assert.equal(c.kind, 'numeric');
  assert.equal(c.abs, 2);
  assert.equal(c.rel, 2);
  assert.equal(c.relPct, 200);
  // a decrease is negative: 4 -> 1: rel = -3 / 4
  assert.ok(Math.abs(byPath(D.diffJson({ effect: 4 }, { effect: 1 }).fields, 'effect').relPct + 75) < 1e-12);
});

test('diff: summary.maxRelPct is the largest |relPct| over fields and provenance, 0 when nothing numeric moved', () => {
  assert.equal(D.diffJson({ a: 1, b: 'x' }, { a: 1, b: 'y' }).summary.maxRelPct, 0);
  const s = D.diffJson({ a: 1, b: 4, seed: 10 }, { a: 1.1, b: 1, seed: 5 }).summary;
  // a: 0.1/1 = 10 %, b: -75 %, seed (provenance): -50 %.
  assert.ok(Math.abs(s.maxRelPct - 75) < 1e-12);
  // Provenance must also contribute when it is the largest change.
  assert.equal(D.diffJson({ a: 4, seed: 10 }, { a: 3, seed: 2 }).summary.maxRelPct, 80);
});

test('diff: a value that changes type is a "changed" entry, not numeric', () => {
  const c = byPath(D.diffJson({ v: 0.5 }, { v: 'n/a' }).fields, 'v');
  assert.equal(c.kind, 'changed');
  assert.equal(c.before, 0.5);
  assert.equal(c.after, 'n/a');
});

test('diff: unchanged timestamps are silent; changed ones are kind "timestamp"', () => {
  assert.equal(D.diffJson({ builtAt: 't1', x: 1 }, { builtAt: 't1', x: 1 }).fields.length, 0);
  const d = D.diffJson({ builtAt: 't1' }, { builtAt: 't2' });
  assert.deepEqual(d.fields.map(c => [c.path, c.kind]), [['builtAt', 'timestamp']]);
});

test('diff: nested objects report dotted paths', () => {
  const d = D.diffJson({ result: { pooled: { mu: 0.2 } } }, { result: { pooled: { mu: 0.3 } } });
  assert.deepEqual(d.fields.map(c => c.path), ['result.pooled.mu']);
});

test('diff: provenance keys go to the provenance bucket whether added, removed or changed, at top level or nested', () => {
  const d = D.diffJson({ sha: 'aaa', version: '1.0', producedBy: { app: 'x' }, effect: 1 },
                       { seed: 42, version: '1.1', producedBy: { app: 'y' }, effect: 1 });
  const kinds = Object.fromEntries(d.provenance.map(c => [c.path, c.kind]));
  assert.deepEqual(kinds, { sha: 'removed', seed: 'added', version: 'changed', 'producedBy.app': 'changed' });
  assert.equal(d.fields.length, 0);
  assert.equal(d.summary.provenance, 4);
  assert.equal(d.summary.fields, 0);
});

test('diff: a non-provenance key nested under an ordinary key stays in fields', () => {
  const d = D.diffJson({ model: { url: 1, note: 'a' } }, { model: { url: 2, note: 'b' } });
  assert.deepEqual(d.fields.map(c => c.path).sort(), ['model.note', 'model.url']);
  assert.equal(d.provenance.length, 0);
});

test('diff: studies are matched by id when they carry no label', () => {
  const a = { studies: [{ id: 1, est: 0.1 }, { id: 2, est: 0.2 }] };
  const b = { studies: [{ id: 2, est: 0.25 }, { id: 3, est: 0.3 }] };
  const d = D.diffJson(a, b);
  assert.equal(d.studies.length, 1);
  const s = d.studies[0].studies;
  assert.deepEqual(s.added.map(x => x.id), [3]);
  assert.deepEqual(s.removed.map(x => x.id), [1]);
  assert.deepEqual(s.changed.map(x => x.key), ['2']);
  assert.deepEqual([d.summary.studiesAdded, d.summary.studiesRemoved, d.summary.studiesChanged], [1, 1, 1]);
});

test('diff: a study list that disappears on one side reports every study removed (or added)', () => {
  const a = { studies: [{ label: 'A', est: 0.1 }, { label: 'B', est: 0.2 }] };
  assert.deepEqual(D.diffJson(a, {}).studies[0].studies.removed.map(x => x.label), ['A', 'B']);
  assert.deepEqual(D.diffJson({}, a).studies[0].studies.added.map(x => x.label), ['A', 'B']);
});

test('renderHtml: number and percentage formats, size class, escaping and empty states', () => {
  const html = D.renderHtml(D.diffJson(
    { sha: 'x', a: 0.5, big: 2000, tiny: 1e-4, p: 100, q: 0.123456789123, effect: 1, s: '<b>',
      studies: [{ label: 'A&B', est: 0.1 }, { label: 'C', est: 0.2 }] },
    { sha: 'y', a: 0.5004, big: 2001, tiny: 2e-4, p: 100.00001, q: 0.234567891234, effect: -1, s: '<i>',
      studies: [{ label: 'A&B', est: 0.3 }, { label: 'D', est: 1 }] }));
  const row = path => { const m = html.match(new RegExp('<tr class="d-row d-\\w+"><td class="d-path">' + path + '</td>.*?</tr>')); assert.ok(m, path); return m[0]; };
  // 0.5 -> 0.5004: 100 * 0.0004/0.5 = 0.08 % (between 0.01 and 1: two decimals, small).
  assert.match(row('a'), /<td class="d-before">0\.5<\/td><td class="d-after">0\.5004<\/td>.*d-small">\+0\.08%</);
  // Large and small values retain their digits without forced exponential formatting.
  assert.match(row('big'), /2000<\/td><td class="d-after">2001/);
  assert.match(row('tiny'), /0\.0001<\/td><td class="d-after">0\.0002.*d-big">\+100\.0%</);
  // below 0.01 %: four decimals
  assert.match(row('p'), /d-small">\+0\.0000%</);
  // Values are rounded to ten significant digits when that keeps them distinct.
  assert.match(row('q'), /<td class="d-before">0\.1234567891<\/td><td class="d-after">0\.2345678912<\/td>/);
  // 1 -> -1: rel = -2/1 = -200 %, one decimal, big (> 5 %)
  assert.match(row('effect'), /d-big">-200\.0%</);
  assert.match(row('s'), /&quot;&lt;b&gt;&quot;/);
  assert.match(html, /<h3>Provenance<\/h3>.*<td class="d-path">sha<\/td>/);
  assert.match(html, /Added \(1\):<\/strong> D</);
  assert.match(html, /Removed \(1\):<\/strong> C</);
  assert.match(html, /<td class="d-path">A&amp;B\.est<\/td><td class="d-before">0\.1<\/td><td class="d-after">0\.3<\/td>/);
  assert.equal(D.renderHtml(D.diffJson({ x: 1 }, { x: 1 })), '<p class="d-empty">No semantic differences between A and B.</p>');
  assert.equal(D.renderHtml(null), '');
});

test('renderHtml: a percentage between 1 % and 5 % is small, an added key shows the empty marker', () => {
  const html = D.renderHtml(D.diffJson({ a: 100 }, { a: 103, extra: 0 }));
  assert.match(html, /d-small">\+3\.0%</); // 100 * 3/100 = 3 %.
  assert.match(html, /<td class="d-path">extra<\/td><td class="d-before"><em class="d-empty">∅<\/em><\/td><td class="d-after">0<\/td>/);
});

test('diff: an object replaced by a plain value (or the reverse) is one "changed" entry at that path', () => {
  const d = D.diffJson({ model: { tau2: 0.1 } }, { model: 'FE' });
  assert.deepEqual(d.fields.map(c => [c.path, c.kind]), [['model', 'changed']]);
  assert.deepEqual(d.fields[0].before, { tau2: 0.1 });
  const r = D.diffJson({ model: 'FE' }, { model: { tau2: 0.1 } });
  assert.deepEqual(r.fields.map(c => [c.path, c.kind]), [['model', 'changed']]);
});

test('renderHtml: only the study sections that have entries are shown; id-only studies are named by id', () => {
  const onlyChanged = D.renderHtml(D.diffJson({ studies: [{ label: 'A', est: 0.1 }] }, { studies: [{ label: 'A', est: 0.2 }] }));
  assert.doesNotMatch(onlyChanged, /Added|Removed/);
  assert.match(onlyChanged, /<td class="d-path">A\.est<\/td>/);
  const onlyAdded = D.renderHtml(D.diffJson({ studies: [{ id: 7, est: 0.1 }] }, { studies: [{ id: 7, est: 0.1 }, { id: 9, est: 0.3 }] }));
  assert.match(onlyAdded, /Added \(1\):<\/strong> 9</);
  assert.doesNotMatch(onlyAdded, /Removed|d-table/);
  const onlyRemoved = D.renderHtml(D.diffJson({ studies: [{ id: 7, est: 0.1 }, { id: 9, est: 0.3 }] }, { studies: [{ id: 7, est: 0.1 }] }));
  assert.match(onlyRemoved, /Removed \(1\):<\/strong> 9</);
  assert.doesNotMatch(onlyRemoved, /Added|d-table/);
  // fields only: no provenance or studies heading
  const onlyFields = D.renderHtml(D.diffJson({ x: 1 }, { x: 2 }));
  assert.match(onlyFields, /^<h3>Result fields<\/h3>/);
  assert.doesNotMatch(onlyFields, /Provenance|Studies/);
  // provenance only
  assert.match(D.renderHtml(D.diffJson({ sha: 'a' }, { sha: 'b' })), /^<h3>Provenance<\/h3>[^]*<\/table>$/);
});
