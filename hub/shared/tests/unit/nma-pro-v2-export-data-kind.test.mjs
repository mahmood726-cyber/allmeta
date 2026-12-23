// nma-pro-v2, exported R scripts: the script must use the data that the page analyses for the chosen effect measure.
// calcEffects uses event counts for OR / RR / HR / RD and means / SDs for MD / SMD. The built-in demo network has both;
// its OR scripts used to hand the means to pairwise(sm = "OR"), which R refuses.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../../../nma-pro-v2/nma-pro-v8.0.html', import.meta.url), 'utf8');
const between = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + a.length); assert.ok(i >= 0 && j > i, `not found: ${a}`); return html.slice(i, j); };
const builder = between('const RScriptBuilder={', '\n};') + '\n};';
const demo = between('function loadDemo(){', '\nfunction ');
const ctx = vm.createContext({ Security: { toRString: (s) => JSON.stringify(String(s)) } });
vm.runInContext(builder + '\n;globalThis.B = RScriptBuilder;', ctx);
const list = demo.slice(demo.indexOf('AppState.studies=') + 'AppState.studies='.length);
const DEMO = vm.runInContext('(' + list.slice(0, list.indexOf('];') + 1) + ')', ctx);
const kind = (studies, em) => ctx.B.dataKind(studies, em);

test('the demo network has both kinds of data', () => {
  assert.ok(DEMO.length >= 10);
  for (const s of DEMO) for (const k of ['events1', 'n1', 'events2', 'n2', 'mean1', 'sd1', 'mean2', 'sd2']) assert.ok(Number.isFinite(s[k]), `${s.name} ${k}`);
});
test('counts for OR, RR, HR and RD; means for MD and SMD', () => {
  for (const em of ['OR', 'RR', 'HR', 'RD']) assert.equal(kind(DEMO, em), 'counts', em);
  for (const em of ['MD', 'SMD']) assert.equal(kind(DEMO, em), 'continuous', em);
});
test('the demo OR script passes events, not means, to pairwise()', () => {
  const r = ctx.B.build(DEMO, { effectMeasure: 'OR' }), code = typeof r === 'string' ? r : r.code;
  assert.match(code, /event = c\(1135, 1021, /);
  assert.match(code, /pairwise\([^\n]*event = wide\("event"\)/);
  assert.doesNotMatch(code, /mean = /);
});
test('an effect with its standard error is still used directly', () => {
  const s = [{ name: 'a', treatment1: 'A', treatment2: 'B', yi: 0.2, se: 0.1, events1: 1, n1: 10, events2: 2, n2: 10 }];
  for (const em of ['OR', 'MD']) assert.equal(kind(s, em), 'direct');
});
