import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Codex B20 on 694145a3: "Smith, 2020, 0.22, 0.11" keeps main's reading (est 2020, SE 0.22) with a warning
// naming line 1, but the results export and the R script carried no warning, so the exported analysis
// (PM pooled 673.24, tau2 1.36e6) said nothing. The row-naming notes must travel with both exports.
// Run from the repository root: node --test cumulative-subgroup/tests/export-warnings.test.mjs
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const piece = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i > 0 && j > i, a); return html.slice(i, j); };
const ctx = vm.createContext({});
vm.runInContext(piece('    function parseStudies(text) {', '    // ---- Pooling ----') +
  piece('    function rScript(studies, state', '    function loadSaved()') +
  '\nthis.parseStudies = parseStudies; this.rScript = rScript; this.withInputNotes = typeof withInputNotes === "function" ? withInputNotes : null;', ctx);

const input = 'Smith, 2020, 0.22, 0.11\nJones B,-0.31,0.14\nTrial C,0.04,0.19';

test('the R script starts with the input notes, naming the line', () => {
  const p = ctx.parseStudies(input);
  assert.equal(p.studies[0].est, 2020);          // main's reading is kept
  const r = ctx.rScript(p.studies, { view: 'cumulative' }, p.warnings);
  assert.match(r, /^# Auto-generated/);
  assert.match(r, /\n# Input notes: check these rows before using this analysis\.\n# Line 1: read as est 2020, SE 0.22/);
  assert.doesNotMatch(ctx.rScript(p.studies, { view: 'cumulative' }, []), /Input notes/);
});

test('the results export carries the input notes', () => {
  assert.equal(typeof ctx.withInputNotes, 'function');
  const p = ctx.parseStudies(input);
  const res = ctx.withInputNotes({ k: 3, mu_final: 673.24 }, p.warnings);
  assert.equal(res.k, 3);
  assert.equal(res.input_warnings.length, 1);
  assert.match(res.input_warnings[0], /^Line 1: read as est 2020/);
  assert.deepEqual(Object.keys(ctx.withInputNotes({ k: 3 }, [])), ['k']);
  assert.equal(ctx.withInputNotes(null, p.warnings), null);
});
