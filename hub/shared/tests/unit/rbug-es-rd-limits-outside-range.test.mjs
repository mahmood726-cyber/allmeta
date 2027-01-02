// mh-peto and analyse-my-data: Wald limits of a risk difference beyond -1 or 1 were printed with no remark
// (9/10 against 1/10: RD 0.800, 95% CI [0.537, 1.063]). Fault class of effectsize register row C070.
// Reference: exact arithmetic, RD = 0.8, SE = sqrt(0.9 x 0.1 / 10 + 0.1 x 0.9 / 10) = 0.134164..., limits
// 0.8 -+ 1.959964 x SE = 0.53704, 1.06296 (metafor escalc(measure = "RD") gives the same; it does not truncate either).
// The numbers stay as they are; the pages now name the limits that are outside the possible range.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const A = require('../../../../shared/analyse-my-data.js');

function fnSource(src, name) {
  const start = src.search(new RegExp('function\\s+' + name + '\\s*\\('));
  assert.ok(start >= 0, 'function ' + name + ' not found');
  let i = src.indexOf('{', src.indexOf(')', start)), depth = 0;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'") { const q = c; i++; while (src[i] !== q) { if (src[i] === '\\') i++; i++; } continue; }
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); continue; }
    if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error('unbalanced');
}

test('analyse-my-data: study limits beyond 1 are named; the numbers are unchanged', () => {
  const t = A.parseTable('study,events_t,n_t,events_c,n_c\nA,9,10,1,10\nB,19,20,1,20\nC,29,30,2,30'), d = A.detect(t), fx = A.toEffects(t, d, { measure: 'RD' }), an = A.analyse(fx);
  const se = Math.sqrt(2 * 0.9 * 0.1 / 10);
  assert.ok(Math.abs(fx.studies[0].yi - 0.8) < 1e-12 && Math.abs(Math.sqrt(fx.studies[0].vi) - se) < 1e-12);
  assert.ok(Math.abs(0.8 + 1.959963984540054 * se - 1.0629566) < 1e-6);
  assert.equal(typeof A.rangeNote, 'function', 'no range note function');
  const note = A.rangeNote(fx, an);
  assert.match(note, /A upper limit 1\.06/); assert.match(note, /B upper limit 1\.0[34]/); assert.match(note, /C upper limit 1\.01/);
  assert.match(note, /between -1 and 1/); assert.match(note, /not truncated/);
  assert.match(note, /pooled upper limit 1\.0[67]/);   // the never-narrower-than-fixed-effect interval (phi floored at 1) reaches past 1; the unfloored 0.801 to 0.980 did not
});

test('analyse-my-data: no note when every limit is possible, for other measures, or on the mirrored side it names the lower limit', () => {
  const mk = (txt, m) => { const t = A.parseTable(txt), d = A.detect(t), fx = A.toEffects(t, d, { measure: m }); return [fx, A.analyse(fx)]; };
  assert.equal(A.rangeNote(...mk('study,events_t,n_t,events_c,n_c\nA,30,100,20,100\nB,25,90,18,95', 'RD')), '');
  assert.equal(A.rangeNote(...mk('study,events_t,n_t,events_c,n_c\nA,9,10,1,10\nB,19,20,1,20', 'OR')), '');
  assert.match(A.rangeNote(...mk('study,events_t,n_t,events_c,n_c\nA,1,10,9,10\nB,1,20,19,20', 'RD')), /A lower limit -1\.06/);
});

test('mh-peto: the same note for per-study and pooled limits', () => {
  const html = readFileSync(new URL('../../../../mh-peto/index.html', import.meta.url), 'utf8');
  const ctx = {}; vm.createContext(ctx); vm.runInContext(fnSource(html, 'rdRangeNote') + '; this.f = rdRangeNote;', ctx);
  const items = [{ label: 'A', lo: 0.5370434, hi: 1.0629566 }, { label: 'B', lo: 0.249, hi: 0.951 }, { label: 'pooled MH RD', lo: 0.792, hi: 1.034 }];
  const note = ctx.f(items, 'RD');
  assert.match(note, /A upper limit 1\.063/); assert.match(note, /pooled MH RD upper limit 1\.034/); assert.doesNotMatch(note, /B /);
  assert.match(note, /not truncated/);
  assert.equal(ctx.f(items, 'OR'), ''); assert.equal(ctx.f([{ label: 'B', lo: 0.249, hi: 0.951 }], 'RD'), '');
  assert.match(html, /rdNote\.textContent = rdRangeNote\(/);   // the page calls it when it renders the per-study table
});
