import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Since 75578603 the results export carries the parser's row notes as a trailing input_warnings key
// whenever the page names a row. The Validate-in-R adapter still required the export's keys to equal the
// fixed list exactly, so export.fields (live) and export_fields (replay) read false for any analysis with
// a parser note, e.g. the "parser notes" and CSV-import warning specs in validate-cumulative-subgroup.
// The check must accept input_warnings only when it equals the page's own notes, and nothing else extra.
// Run from the repository root: node --test cumulative-subgroup/tests/validator-export-notes.test.mjs
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const adapterSrc = fs.readFileSync(new URL('../validate/adapter.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const piece = (src, a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, 'missing: ' + a); return src.slice(i, j); };
const ctx = vm.createContext({});
vm.runInContext(piece(html, '    function parseStudies(text) {', '    // ---- Pooling ----') +
  piece(html, '    function withInputNotes(', '\n    }\n') + '\n    }\n' +
  piece(adapterSrc, 'const CUM_EXPORT', 'const DRAFT_KEY') +
  piece(adapterSrc, 'function exportKeysOk(', '\n}\n') + '\n}\n' +
  'this.parseStudies = parseStudies; this.withInputNotes = withInputNotes; this.exportKeysOk = exportKeysOk; this.SUB_EXPORT = SUB_EXPORT;', ctx);

const base = () => Object.fromEntries(ctx.SUB_EXPORT.map(k => [k, k === '_schema' ? 'cumsub-results-v1' : 1]));

test('an export with the page\'s own input notes passes the field check', () => {
  const p = ctx.parseStudies('Smith, 2020, 0.22, 0.11\nJones B,-0.31,0.14,2001,G\nTrial C,0.04,0.19,2002,G');
  assert.ok(p.warnings.length > 0);
  const ex = ctx.withInputNotes(base(), p.warnings);
  assert.ok(Object.hasOwn(ex, 'input_warnings'));
  assert.equal(ctx.exportKeysOk(ex, ctx.SUB_EXPORT, p.warnings), true);
});
test('controls: no notes passes; notes that differ, notes when the page has none, or another extra key fail', () => {
  assert.equal(ctx.exportKeysOk(base(), ctx.SUB_EXPORT, []), true);
  const w = ['Line 1: something'];
  assert.equal(ctx.exportKeysOk(ctx.withInputNotes(base(), w), ctx.SUB_EXPORT, ['Line 2: other']), false);
  assert.equal(ctx.exportKeysOk(ctx.withInputNotes(base(), w), ctx.SUB_EXPORT, []), false);
  assert.equal(ctx.exportKeysOk(base(), ctx.SUB_EXPORT, w), false);
  assert.equal(ctx.exportKeysOk(Object.assign(base(), { extra: 1 }), ctx.SUB_EXPORT, []), false);
});
test('every export key check in the adapter goes through exportKeysOk', () => {
  assert.doesNotMatch(adapterSrc, /JSON\.stringify\(Object\.keys\(ex\)\) === JSON\.stringify\((CUM|SUB)_EXPORT\)/);
  // Live checks compare against the page's own notes; replay cases expect no notes at all (the 'input' check
  // already fails a replay whose parser warns), so an altered warning record fails only 'input'
  // (validate-cumulative-subgroup.spec.mjs "replay rejects altered parser warning record").
  const live = adapterSrc.slice(adapterSrc.indexOf('function currentState()'));
  const replay = adapterSrc.slice(0, adapterSrc.indexOf('function currentState()'));
  assert.equal((live.match(/exportKeysOk\(ex, (CUM|SUB)_EXPORT, a\.parsed\.warnings\)/g) || []).length, 2);
  assert.equal((replay.match(/exportKeysOk\(ex, (CUM|SUB)_EXPORT, \[\]\)/g) || []).length, 2);
});
