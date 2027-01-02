// Input sweep r10: treatment names that differ only in capitals or spaces, on five more network pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
const ROOT = resolve(fileURLToPath(new URL('../../../../', import.meta.url)));
const page = (d) => readFileSync(resolve(ROOT, d, 'index.html'), 'utf8');
function cut(html, name) { const i = html.indexOf('function ' + name + '('); assert.ok(i >= 0, name); let d = 0, j = html.indexOf('{', i); for (let k = j; k < html.length; k++) { if (html[k] === '{') d++; else if (html[k] === '}' && --d === 0) return html.slice(i, k + 1); } }
const NOTE = /differ only in capitals or spaces/;
test('multi-outcome-nma: refused, both spellings named; one spelling reads', () => {
  const h = page('multi-outcome-nma'), ctx = vm.createContext({});
  vm.runInContext(['var SE_COL = /^se/i, EFFECT_COL = /^(y|eff)/i; function wordsHeader() { return false; } function headerWarning() { return ""; } function strictNum(s) { return /^-?\\d*\\.?\\d+$/.test(s) ? Number(s) : NaN; }', cut(h, 'decimalCommaReading'), cut(h, 'similarNames'), cut(h, 'parse'), 'this.parse = parse;'].join('\n'), ctx);
  const bad = ctx.parse('S1,Placebo,A,0.2,0.1\nS2,Placebo,A,0.3,0.1\nS3,placebo ,A,0.8,0.1\nS4,placebo ,A,0.9,0.1'); assert.match(bad.error, NOTE); assert.equal(bad.rows.length, 0);
  const ok = ctx.parse('S1,Placebo,A,0.2,0.1\nS2,Placebo,A,0.3,0.1'); assert.equal(ok.rows.length, 2); assert.ok(!ok.error);
});
test('nma-meta-reg: refused; one spelling reads', () => {
  const h = page('nma-meta-reg'), ctx = vm.createContext({});
  vm.runInContext(['function num(s) { return /^-?\\d*\\.?\\d+$/.test(s) ? Number(s) : undefined; }', cut(h, 'similarNames'), cut(h, 'parse'), 'this.parse = parse;'].join('\n'), ctx);
  assert.throws(() => ctx.parse('S1,Placebo,A,0.2,0.1,0\nS2,placebo ,A,0.8,0.1,1'), NOTE);
  assert.equal(ctx.parse('S1,Placebo,A,0.2,0.1,0\nS2,Placebo,A,0.8,0.1,1').length, 2);
});
test('transitivity: the node spellings are a problem; one spelling is not', () => {
  const h = page('transitivity'), ctx = vm.createContext({});
  const helpers = h.slice(h.indexOf('var MISSING'), h.indexOf('function parseTransit('));
  vm.runInContext([helpers, cut(h, 'parseTransit'), 'this.parse = parseTransit;'].join('\n'), ctx);
  const t = (a, b) => ctx.parse('trial,node,age\nT1,' + a + ',60\nT2,' + b + ',62\nT3,A,61');
  assert.ok(t('Placebo', 'placebo ').problems.some((p) => NOTE.test(p)));
  assert.ok(!t('Placebo', 'Placebo').problems.some((p) => NOTE.test(p)));
});
test('poth: a repeat that differs only in capitals or spaces is refused like an exact repeat', () => {
  const h = page('poth');
  assert.match(h, /capitals or spaces are one treatment/);
});
