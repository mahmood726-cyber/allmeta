// bayesian-nma: two faults of the "separator inside a label" and "import reads something else than the source" kind.
// 1. A treatment name containing "|" (the page keys network edges as "A|B" and splits the key again): the network
//    drawing threw after the ranking had been written, so the screen showed the NEW ranking beside the effects table
//    of the PREVIOUS data, no heterogeneity line and no network, with no message.
// 2. "Use the contrasts above" (MCMC panel) re-read the contrast box with parseFloat: a row the page itself refuses
//    was copied as numbers ("A, B, -0,32, 0,08" became effect 0, SE 32; "-0.5x" became -0.5), and comment and header
//    lines could become studies. The MCMC then ran on data the quick analysis had refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const html = readFileSync(new URL('bayesian-nma/index.html', root), 'utf8');
const P = require('../../../../bayesian-nma/mcmc-panel.js');

function load() {
  const nodes = new Map();
  const el = (id) => { if (!nodes.has(id)) nodes.set(id, { id, value: '', textContent: '', innerHTML: '', style: {}, setAttribute() {}, addEventListener(t, f) { this['on' + t] = f; } }); return nodes.get(id); };
  const c = { console, Math, Number, JSON, Set, Map, Object, Array, String, isFinite, parseFloat, document: { getElementById: el, querySelector: () => null, addEventListener() {} } };
  c.window = c; vm.createContext(c);
  el('ref').value = 'A'; el('direction').value = 'negative';
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('function fitNMA'));
  vm.runInContext(readFileSync(new URL('shared/upper-tail.js', root), 'utf8'), c);
  vm.runInContext(script, c);
  return { c, el, run(text, ref) { el('src').value = text; el('ref').value = ref || 'A'; el('btn-run').onclick(); } };
}
const FIRST = 'A, B, -0.30, 0.10\nA, C, -0.20, 0.12\nA, D, -0.50, 0.15\nB, C, 0.10, 0.11\nB, D, -0.25, 0.18\nC, D, -0.35, 0.14';
const THREE = (a) => `${a}, B, -0.30, 0.10\nB, C, -0.20, 0.10\n${a}, C, -0.45, 0.12`;

test('a treatment name containing | is analysed and drawn like any other name', () => {
  const plain = load(); plain.run(THREE('Ax'), 'Ax');
  const want = plain.c.__almLastBNMA();
  assert.ok(want && want.effects.length === 2);
  const h = load();
  h.run(FIRST);                                   // an earlier analysis is on screen
  assert.doesNotThrow(() => h.run(THREE('A|x'), 'A|x'));
  const got = h.c.__almLastBNMA();
  assert.ok(got, 'a result is stored');
  assert.deepEqual(got.effects.map((e) => [e.estimate, e.se]), want.effects.map((e) => [e.estimate, e.se]));
  const eff = h.el('eff-body').innerHTML;
  assert.ok(eff.includes('B vs A|x') && eff.includes('C vs A|x'), 'effects table is the new one: ' + eff);
  assert.ok(!eff.includes('D vs A'), 'no row of the previous analysis is left on screen');
  assert.equal((h.el('network').innerHTML.match(/<line /g) || []).length, 3, 'three edges drawn');
  assert.ok(h.el('fit-summary').innerHTML.includes('τ²'), 'heterogeneity line shown');
});

test('a treatment named like a built-in object key is analysed like any other name', () => {
  const plain = load(); plain.run(THREE('Ax'), 'Ax');
  const want = plain.c.__almLastBNMA().effects.map((e) => [e.estimate, e.se]);
  for (const name of ['constructor', '__proto__', 'toString']) {
    const h = load();
    assert.doesNotThrow(() => h.run(THREE(name), name), name);
    assert.deepEqual(h.c.__almLastBNMA().effects.map((e) => [e.estimate, e.se]), want, name);
    assert.equal(h.c.__almLastBNMA().reference, name);
  }
  const d = load(); d.run('constructor, B, -0.3, 0.1\nC, D, -0.2, 0.1', 'B');
  assert.match(d.el('eff-body').innerHTML, /disconnected/);
});

test('names that would collide when joined with | keep their own edges', () => {
  const h = load();
  h.run('A, B|C, -0.30, 0.10\nA|B, C, -0.20, 0.10\nA, C, -0.45, 0.12\nB|C, C, 0.1, 0.2\nA|B, A, 0.1, 0.2', 'A');
  assert.equal((h.el('network').innerHTML.match(/<line /g) || []).length, 5);
});

test('"Use the contrasts above" copies only what the page itself reads', () => {
  // rows the quick analysis refuses are not turned into numbers
  for (const bad of ['A, B, -0,32, 0,08', 'A, C, -0.5x, 0.1', 'A, B, 0.1', 'A, A, 0.1, 0.2', 'A, B, 0.1, -0.2']) {
    assert.throws(() => P.fromPageContrasts('B, C, 0.1, 0.2\n' + bad), /line 2/i, bad);
  }
  // header and comment lines are not studies; valid rows keep their direction (effect of the first against the second)
  const text = P.fromPageContrasts('treat1, treat2, TE, seTE\n# a note, with, 2, commas\nZeta, Alpha, 0.25, 0.1\nAlpha, Mid, -0.4, 0.2');
  assert.equal(text, 'row1, Alpha, NA, NA\nrow1, Zeta, 0.25, 0.1\nrow2, Mid, NA, NA\nrow2, Alpha, -0.4, 0.2');
  assert.equal(P.fromPageContrasts(''), '');
});
