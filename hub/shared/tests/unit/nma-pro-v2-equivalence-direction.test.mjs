// nma-pro-v2 "Equivalence/NI Test" (EquivalenceNMA.analyze): the non-inferiority test and the
// Superior / Inferior labels must follow the page's direction setting (AppState.direction; default
// 'lower' = a lower value is better). Before the fix the non-inferiority test was always
// "estimate > -margin", so with the default direction a treatment with OR 5 against the reference
// (95% CI far above the margin 1.2) was labelled "Non-inferior", and a clearly better one was not
// non-inferior; with direction 'higher' the Superior / Inferior labels were reversed.
// Reference: one-sided z tests written out below with the same normal tail (exact mathematics).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../../../nma-pro-v2/nma-pro-v8.0.html', import.meta.url), 'utf8');
function block(decl) {
  const s = html.indexOf(decl); assert.ok(s >= 0, decl);
  let i = html.indexOf('{', s), d = 0;
  for (; i < html.length; i++) { if (html[i] === '{') d++; else if (html[i] === '}') { d--; if (!d) break; } }
  return html.slice(s, i + 1);
}
function engine(direction, measure = 'OR') {
  const c = { Math }; vm.createContext(c);
  vm.runInContext(readFileSync(new URL('../../../../shared/upper-tail.js', import.meta.url), 'utf8'), c);
  vm.runInContext('const MainRNG={random:Math.random};' + block('const Stats=') + ';function getCritVal(l){return 1.6448536269514722}' +
    `;var AppState={effectMeasure:${JSON.stringify(measure)},confLevel:0.95,midThreshold:0.2,direction:${JSON.stringify(direction)}};` +
    block('const EquivalenceNMA=') + ';globalThis.E=EquivalenceNMA;globalThis.S=Stats;', c);
  return c;
}
const results = {
  reference: 'A', treatments: ['A', 'Worse', 'Better', 'Same', 'Vague'],
  effects: { effects: {
    Worse: { estimate: Math.log(5), se: 0.2, pValue: 1e-15 },
    Better: { estimate: Math.log(0.2), se: 0.2, pValue: 1e-15 },
    Same: { estimate: 0.01, se: 0.03, pValue: 0.74 },
    Vague: { estimate: 0.5, se: 1, pValue: 0.62 },
  } },
};
const by = (c, dir) => { c.R = results; const r = vm.runInContext('E.analyze(R)', c); return Object.fromEntries(r.comparisons.map(x => [x.treatment, x])); };

test('lower is better (default): a ratio of 5 is Inferior, never Non-inferior; a ratio of 0.2 is Superior and non-inferior', () => {
  const c = engine('lower'), r = by(c);
  assert.equal(r.Worse.classification, 'Inferior');
  assert.equal(r.Worse.nonInferior, false);
  assert.equal(r.Better.classification, 'Superior');
  assert.equal(r.Better.nonInferior, true);
  assert.equal(r.Same.classification, 'Equivalent');
  assert.equal(r.Vague.classification, 'Inconclusive');
  // NI p = P(Z < (est - log margin) / se): the estimate lies significantly below the upper margin
  const lm = Math.log(1.2);
  for (const k of ['Worse', 'Better', 'Same', 'Vague']) {
    const e = results.effects.effects[k];
    const want = vm.runInContext(`S.pnorm(${(e.estimate - lm) / e.se})`, c);
    assert.ok(Math.abs(r[k].pNonInf - want) <= 1e-12 * Math.max(1, want), `${k}: NI p ${r[k].pNonInf} vs ${want}`);
  }
});

test('higher is better: the same numbers give the mirror-image labels', () => {
  const c = engine('higher'), r = by(c);
  assert.equal(r.Worse.classification, 'Superior');      // estimate far above the reference
  assert.equal(r.Worse.nonInferior, true);
  assert.equal(r.Better.classification, 'Inferior');
  assert.equal(r.Better.nonInferior, false);
  assert.equal(r.Same.classification, 'Equivalent');
  const lm = Math.log(1.2), e = results.effects.effects.Better;
  const want = vm.runInContext(`S.pnormU(${(e.estimate + lm) / e.se})`, c);
  assert.ok(Math.abs(r.Better.pNonInf - want) <= 1e-12);
});

test('a treatment is never Superior without also being non-inferior, in either direction, on either scale', () => {
  for (const dir of ['lower', 'higher']) for (const m of ['OR', 'MD']) {
    const c = engine(dir, m);
    for (let est = -3; est <= 3; est += 0.25) for (const se of [0.05, 0.3, 1]) {
      c.R = { reference: 'A', treatments: ['A', 'B'], effects: { effects: { B: { estimate: est, se, pValue: 2 * (1 - 0.5 * (1 + Math.tanh(Math.abs(est / se) * 0.85))) } } } };
      const x = vm.runInContext('E.analyze(R).comparisons[0]', c);
      if (x.classification === 'Superior') assert.equal(x.nonInferior, true, `${dir} ${m} est ${est} se ${se}`);
      if (x.classification === 'Inferior') assert.equal(x.nonInferior, false, `${dir} ${m} est ${est} se ${se}`);
      if (x.equivalent) assert.equal(x.nonInferior, true);
    }
  }
});

test('ratio margins stay symmetric on the log scale: [1/1.2, 1.2], not [0, 1.2]', () => {
  const c = engine('lower');
  c.R = { reference: 'A', treatments: ['A', 'B'], effects: { effects: { B: { estimate: Math.log(0.11), se: 0.27, pValue: 1e-12 } } } };
  const x = vm.runInContext('E.analyze(R).comparisons[0]', c);
  assert.equal(x.equivalent, false);                     // a ratio of 0.11 is not equivalent to no effect
  assert.ok(Math.abs(x.logMargin - Math.log(1.2)) < 1e-15);
});
