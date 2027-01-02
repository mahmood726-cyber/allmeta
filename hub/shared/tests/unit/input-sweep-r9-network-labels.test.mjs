// Input sweep r9: treatment names that differ only in capitals or spaces split a network without a word.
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
test('bayesian-nma: Placebo / "placebo " is refused with both spellings named; a clean network is untouched', () => {
  const h = page('bayesian-nma'), ctx = vm.createContext({}); vm.runInContext(cut(h, 'similarNames') + cut(h, 'parse') + ';this.parse=parse;', ctx);
  const bad = ctx.parse('Placebo,A,0.2,0.1\nplacebo ,A,0.8,0.1\nPlacebo,A,0.2,0.1'); assert.ok(bad.errors.some((e) => NOTE.test(e.reason)));
  const ok = ctx.parse('Placebo,A,0.2,0.1\nPlacebo,B,0.3,0.1\nA,B,0.1,0.1'); assert.equal(ok.errors.length, 0); assert.equal(ok.rows.length, 3);
});
test('multiplicative-nma: the same, and the network is not fitted', () => {
  const h = page('multiplicative-nma'), ctx = vm.createContext({});
  const src = h.slice(h.indexOf('function fields('), h.indexOf('function syncReferenceOptions('));
  vm.runInContext(['var num = function (s) { var x = Number(s); return s === "" ? NaN : x; };', src, 'this.parse = parse;'].join('\n'), ctx);
  const bad = ctx.parse('Placebo,A,0.2,0.1\nplacebo ,A,0.8,0.1\nPlacebo,A,0.2,0.1'); assert.equal(bad.rows.length, 0); assert.ok(bad.errs.some((e) => NOTE.test(e)));
  const ok = ctx.parse('Placebo,A,0.2,0.1\nPlacebo,B,0.3,0.1\nA,B,0.1,0.1'); assert.equal(ok.rows.length, 3); assert.equal(ok.errs.length, 0);
});
test('nma-survival-nph: the same', () => {
  const h = page('nma-survival-nph'), ctx = vm.createContext({});
  vm.runInContext(h.slice(h.indexOf('var NUM'), h.indexOf('function parse(')) + '\n' + cut(h, 'similarNames') + '\n' + cut(h, 'parse') + ';this.parse=parse;', ctx);
  const bad = ctx.parse('S1,Placebo,0-12,10,100\nS1,A,0-12,20,100\nS2,placebo ,0-12,10,100\nS2,A,0-12,40,100'); assert.ok(bad.errors.some((e) => NOTE.test(e)));
  const ok = ctx.parse('S1,Placebo,0-12,10,100\nS1,A,0-12,20,100\nS2,Placebo,0-12,10,100\nS2,A,0-12,40,100'); assert.equal(ok.errors.length, 0);
});
