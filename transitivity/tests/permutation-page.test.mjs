import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';
import T from '../transitivity-test.js';

export const page = () => loadPage('transitivity/index.html', {
  shared: ['shared/transitivity-v1.js', 'transitivity/transitivity-test.js']
});
const input = 'trial,node,n,age\na,A,10,1\nb,A,90,2\nc,B,20,4\nd,B,80,6';
function screen(p, data) { p.el('f-transit').value = data; p.fire('btn-run'); return p.ctx.__lastPerm; }

test('page integrates weighted tests, excludes n from modifiers and retains reviewer judgements', () => {
  const p = page(), r = screen(p, input);
  assert.equal(r.modifiers.length, 1);
  assert.equal(r.modifiers[0].weighted, true);
  assert.equal(r.modifiers[0].nStudies, 4);
  assert.match(text(p.el('perm-out').innerHTML), /exact \(6\), n-weighted/);
  assert.match(text(p.el('pair-out').innerHTML), /A vs B/);
  p.ctx.__almTransitivity.judge('transitivity', 'age', 'concern', 'Different populations');
  screen(p, input);
  assert.equal(p.ctx.__almTransitivity.judgements().modifiers[0].reason, 'Different populations');
  assert.equal(screen(p, input.replace('b,A,90,2', 'b,A,,2')).modifiers[0].weighted, false);
});

test('bad and empty input clear both permutation results and previous pairwise tables', () => {
  for (const bad of ['', 'trial,node,age', input.replace('90,2', '90,2 years'),
    input.replace('90,2', '-1,2'), input.replace('90,2', '1.5,2'),
    input.replace('90,2', '90%,2'), input.replace('90,2', 'many,2'),
    input.replace('n,age', 'n,sample size')]) {
    const p = page(); screen(p, input); screen(p, bad);
    assert.equal(p.ctx.__lastPerm, null, bad);
    assert.equal(p.el('pair-out').innerHTML, '');
    assert.doesNotMatch(p.el('perm-out').innerHTML, /<table/);
  }
});

test('prototype labels and markup are safe in both new tables', () => {
  const p = page();
  const r = screen(p, input.replaceAll(',A,', ',__proto__,').replaceAll(',B,', ',constructor,').replace('age', '<img src=x>'));
  assert.equal(r.assessed, 1);
  assert.equal(r.pairs.length, 1);
  for (const id of ['perm-out', 'pair-out']) {
    assert.match(p.el(id).innerHTML, /&lt;img src=x&gt;/);
    assert.doesNotMatch(p.el(id).innerHTML, /<img/);
  }
});

test('missing modifier values cannot reverse and duplicate comparison pairs', () => {
  const r = T.assessTransitivityTest({
    trials: [{ node:'A', mods:{x:1} }, { node:'B', mods:{x:3,y:3} },
      { node:'A', mods:{x:2,y:1} }, { node:'B', mods:{x:4,y:4} }, { node:'A', mods:{y:2} }],
    modifiers: [{id:'x',name:'X'}, {id:'y',name:'Y'}]
  });
  assert.equal(r.pairs.length, 1);
  assert.deepEqual(r.pairs[0].pair, ['A','B']);
});

test('permutation p-values do not change with the modifier measurement unit', () => {
  const g = scale => ({ A:[1,2].map(value=>({value:value*scale})), B:[3,4].map(value=>({value:value*scale})) });
  for (const maxExact of [0, 100]) {
    const a = T.permutationTest(g(1), { maxExact, nPerm:999 });
    const b = T.permutationTest(g(1e-8), { maxExact, nPerm:999 });
    assert.equal(a.p, b.p);
    assert.equal(a.minP, b.minP);
  }
});

test('too little information is not a positive permutation verdict', () => {
  const p = page(); screen(p, 'trial,node,age\na,A,1\nb,B,2');
  assert.equal(p.ctx.__lastPerm.assessed, 0);
  assert.match(p.el('perm-out').innerHTML, /verdict warn/);
  p.fire('btn-example');
  assert.match(text(p.el('perm-out').innerHTML), /not evidence that transitivity holds/);
  assert.equal(p.ctx.__lastTransit.flags, 1);
});
