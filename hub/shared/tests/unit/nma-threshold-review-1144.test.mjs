import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const T = require('../../../../nma/threshold.js');
const HT = require('../../../../HTA/src/engine/nmaThreshold.js');
const panelSource = fs.readFileSync(new URL('../../../../nma/threshold-panel.js', import.meta.url), 'utf8');
const header = 'studlab,treat1,treat2,TE,seTE\n';
const data = (te) => `s1,B,A,${te},0.1\ns2,B,A,${te},0.1`;
const rows = (te) => T.parse(header + data(te), { direction: 't1-t2' }).rows;

// Exercise the panel's actual click handler, including its parser options and rendering.
function panel() {
  const elements = new Map();
  const element = () => ({ style: {}, value: '', innerHTML: '', events: {},
    setAttribute() {}, addEventListener(name, fn) { this.events[name] = fn; } });
  const main = { parentNode: { insertBefore(section) {
    elements.set(section.id, section);
    for (const [, id] of section.innerHTML.matchAll(/id="([^"]+)"/g)) elements.set(id, element());
  } } };
  const document = { readyState: 'complete', querySelector: () => main,
    createElement: element, getElementById: (id) => elements.get(id) };
  const window = { AlmNmaThresh: T };
  vm.runInNewContext(panelSource, { document, window });
  const el = (id) => elements.get('thr-' + id);
  return { el, run(text, mcid = 0, mcidType = 'decision') {
    for (const [id, value] of Object.entries({ data: text, opt: 'max', rank: '1', tau2: '0', mcid: String(mcid), mcidtype: mcidType })) el(id).value = value;
    el('data').events.input();
    if (el('reference')) el('reference').value = 'A';
    el('run').events.click();
    assert.ok(window._almNmaThresh(), el('notice').innerHTML);
    return window._almNmaThresh();
  } };
}

test('1144: unheaded panel input follows the labelled effect of treatment 1 against 2', () => {
  const p = panel();
  const headed = p.run(header + data(0.5));
  assert.deepEqual(headed.kstar, ['B']);
  const unheaded = p.run(data(0.5));
  assert.deepEqual(unheaded.kstar, headed.kstar);
  assert.deepEqual(unheaded.points, headed.points);
  assert.match(p.el('notice').innerHTML, /treatment 1 minus treatment 2/);
});

test('1144: exact ties have a directional zero threshold and flag both studies', () => {
  const p = panel(), result = p.run(header + data(0));
  assert.deepEqual(result.kstar, ['A']);
  const shifted = rows(0); shifted[0].te = 0.001;
  assert.deepEqual(T.analyse(shifted, { optMax: true }).kstar, ['B']);
  for (const point of result.points) {
    assert.equal(point.hi, 0);
    assert.equal(point.lo, -Infinity);
    assert.deepEqual(point.hiNewKstar, ['B']);
    assert.equal(point.sensitive, true);
  }
  assert.match(p.el('summary').innerHTML, /data-key="nsens" data-value="2"/);
});

test('1144: an empty MCID decision set has a finite entry threshold', () => {
  const p = panel(), result = p.run(header + data(0.1), 0.2);
  assert.deepEqual(result.kstar, []);
  for (const point of result.points) {
    assert.ok(Math.abs(point.hi - 0.2) < 1e-12, `upper shift: ${point.hi}`);
    assert.equal(point.lo, -Infinity);
    assert.deepEqual(point.hiNewKstar, ['B']);
  }
  for (const [te, expected] of [[0.29, []], [0.31, ['B']]]) {
    const shifted = rows(0.1); shifted[0].te = te;
    assert.deepEqual(T.analyse(shifted, { optMax: true, mcid: 0.2 }).kstar, expected);
  }
});

test('1144: zero thresholds follow minimisation and rank tie-breaking', () => {
  for (const optMax of [true, false]) for (const trtRank of [1, 2]) {
    const opts = { optMax, trtRank }, result = T.analyse(rows(0), opts);
    for (const [side, shift] of [['lo', -0.001], ['hi', 0.001]]) {
      const shifted = rows(0); shifted[0].te = shift;
      const next = T.analyse(shifted, opts).kstar;
      const changes = next[0] !== result.kstar[0];
      assert.equal(result.points[0][side], changes ? 0 : (shift < 0 ? -Infinity : Infinity));
      assert.deepEqual(result.points[0][side + 'NewKstar'], changes ? next : null);
    }
  }
});

test('1144: empty MCID entry respects direction and treatment subsets', () => {
  for (const optMax of [true, false]) {
    const direction = optMax ? 1 : -1;
    const input = rows(direction * 0.1).concat({ study: 's3', t1: 'C', t2: 'A', te: direction * 0.15, se: 0.1 });
    const opts = { optMax, mcid: 0.2, trtSub: ['B'] };
    const result = T.analyse(input, opts), side = optMax ? 'hi' : 'lo';
    assert.deepEqual(result.kstar, []);
    assert.ok(Math.abs(result.points[0][side] - direction * 0.2) < 1e-12);
    assert.deepEqual(result.points[0][side + 'NewKstar'], ['B']);
    assert.equal(result.points[2].lo, -Infinity);
    assert.equal(result.points[2].hi, Infinity);
    input[0].te += direction * 0.21;
    assert.deepEqual(T.analyse(input, opts).kstar, ['B']);
  }
});

test('1144: the HTA engine copy preserves zero and empty-decision thresholds', () => {
  assert.equal(HT.analyse(rows(0), { optMax: true }).points[0].hi, 0);
  assert.ok(Math.abs(HT.analyse(rows(0.1), { optMax: true, mcid: 0.2 }).points[0].hi - 0.2) < 1e-12);
});

// Constructed review inputs, not clinical observations. Refit independently on
// either side of each claimed boundary before checking the threshold result.
const mcidCases = [
  { name: 'opposite MCID crossing', effects: [0.6, 0.5], mcid: 0.2,
    point: 1, side: 'hi', shift: 0.3, before: ['B', 'C'], after: ['C'] },
  { name: 'reference-ineligible entrant', effects: [0.5, 0.1], mcid: 0.2,
    point: 0, side: 'lo', shift: -0.3, before: ['B'], after: [] },
  { name: 'exact MCID boundary', effects: [0.25], mcid: 0.25,
    point: 0, side: 'lo', shift: 0, before: ['B'], after: [] },
  { name: 'positive change margin at an exact tie', effects: [0], mcid: 0.2, rule: 'change',
    point: 0, side: 'hi', shift: 0.2, before: ['A'], after: ['B'] },
];
for (const engine of [T, HT]) for (const c of mcidCases) test(`1144 adversarial ${engine === T ? 'NMA' : 'HTA'}: ${c.name}`, () => {
  const input = c.effects.map((te, i) => ({ study: `s${i + 1}`, t1: ['B', 'C'][i], t2: 'A', te, se: 0.25 }));
  const opts = { optMax: true, trtRank: 1, tau2: 0, mcid: c.mcid, mcidType: c.rule || 'decision' };
  const moved = shift => input.map((r, i) => ({ ...r, te: r.te + (i === c.point ? shift : 0) }));
  const direction = c.side === 'hi' ? 1 : -1;
  assert.deepEqual(engine.analyse(input, opts).kstar, c.before);
  if (c.rule !== 'change') assert.deepEqual(engine.analyse(moved(c.shift - direction * 1e-5), opts).kstar, c.before);
  assert.deepEqual(engine.analyse(moved(c.shift + direction * 1e-5), opts).kstar, c.after);
  if (c.rule === 'change') {
    assert.ok(T.fit(moved(c.shift - 1e-5), {}).meanDk[0] < c.mcid);
    assert.ok(T.fit(moved(c.shift + 1e-5), {}).meanDk[0] > c.mcid);
  }
  const p = panel();
  const text = header + input.map(r => [r.study, r.t1, r.t2, r.te, r.se].join(',')).join('\n');
  const result = engine === T ? p.run(text, c.mcid, opts.mcidType) : engine.analyse(input, opts), point = result.points[c.point];
  assert.ok(Math.abs(point[c.side] - c.shift) < 1e-12, `${c.side}: ${point[c.side]}, expected ${c.shift}`);
  assert.deepEqual(point[c.side + 'NewKstar'], c.after);
  assert.equal(point.sensitive, true);
  if (c.shift === 0 && engine === T) assert.match(p.el('summary').innerHTML, /data-key="nsens" data-value="1"/);
});
