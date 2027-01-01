import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';

const KEY = 'ma-comparisons-v1';
const study = (id, treatments, year) => ({ id, year, arms: treatments.map(treatment => ({ treatment, events: 1, n: 10 })) });
const NET = [study('S1', ['A', 'B'], 2010), study('S2', ['B', 'C'], 2014)];
function page(studies = NET) {
  return loadPage('transitivity/index.html', {
    shared: ['shared/transitivity-v1.js', 'shared/ma-comparisons-v1.js'],
    pick: s => /assessTransitivity/.test(s),
    storage: studies === null ? {} : { [KEY]: JSON.stringify({ _schema: KEY, effectMeasure: 'OR', studies }) },
  });
}

test('the page explains explicit import and wires the shared reader and notification', () => {
  const p = page();
  assert.match(p.html, /does not receive the network from the other pages automatically/);
  for (const src of ['ma-comparisons-v1.js', 'toast.js']) assert.ok(p.html.includes(`src="../shared/${src}"`));
  assert.match(p.html, /id="btn-bus-load"/);
  assert.match(p.html, /id="bus-status"[^>]*role="status"/);
});

test('loads trial, node and year, screens those years and explains missing modifiers', () => {
  const p = page();
  p.el('f-rep').value = 'Age,50,51,10';
  p.fire('btn-bus-load');
  assert.deepEqual(p.el('f-transit').value.split('\n').filter(l => !l.startsWith('#')), [
    'trial, node, Publication year', 'S1, A, 2010', 'S1, B, 2010', 'S2, B, 2014', 'S2, C, 2014',
  ]);
  assert.match(p.el('bus-status').textContent, /Loaded 4 trial.*2 studies and 3 treatments/);
  assert.match(p.el('bus-status').textContent, /effect-modifier covariates.*still to be entered/);
  assert.equal(p.el('f-rep').value, 'Age,50,51,10');
  const m = p.ctx.__lastTransit.modifiers[0];
  assert.equal(m.nodeMeans.A, 2010);
  assert.equal(m.nodeMeans.B, 2012);
  assert.equal(m.nodeMeans.C, 2014);
  assert.equal(m.range, 4);
  // Independently reproduced by bus-reference.R (sample SD / mean).
  assert.ok(Math.abs(m.cv - 0.0009940357852882703) < 1e-15);
  assert.match(text(p.el('transit-out').innerHTML), /2010.00 2012.00 2014.00 CV 0.001.*range 4.00/);
});

test('no years imports labels without inventing a modifier or retaining old screening', () => {
  const p = page([study('S1', ['A', 'B'])]);
  p.fire('btn-example');
  p.fire('btn-bus-load');
  assert.match(p.el('bus-status').textContent, /no covariate was loaded/);
  assert.equal(p.el('f-transit').value.split('\n').slice(1).join('\n'), 'trial, node\nS1, A\nS1, B');
  assert.equal(p.ctx.__lastTransit, null);
  assert.match(text(p.el('transit-out').innerHTML), /add effect-modifier columns/);
});

test('partial years remain blank and duplicate arms and object-property names are handled', () => {
  const p = page([study('S1', ['constructor', '__proto__', 'constructor'], 2010), study('S2', ['__proto__', 'toString'])]);
  p.fire('btn-bus-load');
  assert.match(p.el('bus-status').textContent, /Loaded 4 trial.*3 treatments.*year from 1 of 2/);
  assert.match(p.el('f-transit').value, /S2, __proto__, \nS2, toString, $/);
  assert.equal(p.ctx.__lastTransit.nodes.length, 3);
});

for (const [name, studies, message] of [
  ['empty', null, /Shared network bus is empty/],
  ['single treatment', [study('S1', ['A', ' A '])], /fewer than 2 distinct treatments/],
  ['comma', [study('S1', ['A, low', 'B'])], /A, low/],
  ['newline', [study('S1', ['A\nlow', 'B'])], /line break/],
  ['comment id', [study('  #S1', ['A', 'B'])], /leading #/],
  ['blank', [study('S1', [' ', 'B'])], /blank/],
  ['malformed', [null], /each study needs/],
  ['missing arms', [{ id: 'S1' }], /each study needs/],
]) test(`${name} bus is refused with a status and toast, leaving all work intact`, () => {
  const p = page(studies), notices = [];
  p.ctx.Toast = { show: m => notices.push(m) };
  p.fire('btn-example');
  const before = [p.el('f-transit').value, p.el('transit-out').innerHTML, p.el('f-rep').value];
  p.fire('btn-bus-load');
  assert.match(p.el('bus-status').textContent, message);
  assert.equal(notices.at(-1), p.el('bus-status').textContent);
  assert.deepEqual([p.el('f-transit').value, p.el('transit-out').innerHTML, p.el('f-rep').value], before);
});

test('the treatment-free study bus is not treated as a network', () => {
  const p = page(null);
  p.ctx.localStorage.setItem('ma-studies-v1', JSON.stringify({ studies: [{ label: 'S1', est: 1, se: 0.2 }] }));
  p.fire('btn-bus-load');
  assert.match(p.el('bus-status').textContent, /Shared network bus is empty/);
});
