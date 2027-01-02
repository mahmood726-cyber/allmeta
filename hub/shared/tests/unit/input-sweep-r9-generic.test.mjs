// Input sweep r9: date corruption, non-breaking-space thousands, typographic minus, NA in the first rows; optional metadata read whole.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
globalThis.window = globalThis;
const require = createRequire(import.meta.url), ROOT = resolve(fileURLToPath(new URL('../../../../', import.meta.url)));
const G = require(resolve(ROOT, 'shared/input-guard.js')), M = require(resolve(ROOT, 'shared/ma-studies-v1.js'));
const MS = M.MaStudies || globalThis.MaStudies || M;
test('guard: a first row holding 1-Mar, 1 000 (nbsp or thin space) or a typographic minus is a bad value, not a heading', () => {
  for (const t of ['A,1-Mar,2-Mar\nB,0.2,0.1', 'A,1\u00A0000,2\u00A0000\nB,0.2,0.1', 'A,1\u2009000,2\u2009000\nB,0.2,0.1', 'A,\u22120.2,0.1\nB,0.2,0.1'])
    assert.ok(G.check(t).problems.length > 0, JSON.stringify(t));
  assert.equal(G.check('study,est,se\nA,0.2,0.1\nB,0.3,0.1').problems.length, 0);
  assert.equal(G.check('study,estimate (log OR),SE\nA,0.2,0.1').problems.length, 0);
});
const html = readFileSync(resolve(ROOT, 'funnel-plot/index.html'), 'utf8');
function cut(name) { const i = html.indexOf('function ' + name + '('); let d = 0, j = html.indexOf('{', i); for (let k = j; k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) return html.slice(i, k + 1); } }
const ctx = vm.createContext({ window: { AlmInputGuard: G } }); vm.runInContext(cut('parseStudies') + ';this.parseStudies=parseStudies;', ctx);
test('funnel-plot: NA in the first data row is named, not skipped as a heading; a true heading still is skipped', () => {
  const r = ctx.parseStudies('A,NA,NA\nB,0.2,0.1'); assert.equal(r.studies.length, 1); assert.ok(r.warnings.some((w) => /Line 1/.test(w)), JSON.stringify(r.warnings));
  assert.equal(ctx.parseStudies('study,est,se\nA,0.2,0.1').studies.length, 1);
});
test('funnel-plot: dates and grouped numbers in the first row are refused, not read as 1 and 2', () => {
  for (const t of ['A,1-Mar,2-Mar\nB,0.2,0.1', 'A,1\u00A0000,2\u00A0000\nB,0.2,0.1']) assert.equal(ctx.parseStudies(t).studies.length, 0, JSON.stringify(t));
});
test('ma-studies parseCSV: a typographic minus is read as a minus; a first row of bad values is listed; year and moderator are read whole', () => {
  const a = MS.parseCSV('A,\u22120.2,0.1\nB,0.2,0.1'); assert.equal(a.length, 2); assert.equal(a[0].est, -0.2);
  const b = MS.parseCSV('A,1-Mar,2-Mar\nB,0.2,0.1'); assert.equal(b.length, 1); assert.equal(b.skipped.length, 1);
  const c = MS.parseCSV('study,est,se,year,group,moderator\nA,0.2,0.1,1-Mar,G,1\u00A0000'); assert.equal(c.length, 1);
  assert.equal(c[0].year, null); assert.equal(c[0].moderator, null); assert.equal(c.badFields.length, 2);
  assert.equal(MS.parseCSV('A,0.2,0.1,2020,G,1.5')[0].moderator, 1.5);
});
