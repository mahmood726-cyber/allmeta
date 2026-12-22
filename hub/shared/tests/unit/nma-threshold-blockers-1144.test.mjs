import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';

const T = createRequire(import.meta.url)('../../../../nma/threshold.js');
const source = fs.readFileSync(new URL('../../../../nma/threshold-panel.js', import.meta.url), 'utf8');
const HEAD = 'study,treat1,treat2,TE,seTE\n';
const parse = text => T.parse(HEAD + text);
// Constructed regression networks, not clinical source data.
const triangle = parse('s1,B,A,2,1\ns2,C,A,1,1\ns3,C,B,-1,1').rows;

function panel() {
  const elements = new Map();
  const element = () => ({ style: {}, value: '', innerHTML: '', events: {},
    setAttribute() {}, addEventListener(name, fn) { this.events[name] = fn; } });
  const main = { parentNode: { insertBefore(section) {
    elements.set(section.id, section);
    for (const [, id] of section.innerHTML.matchAll(/id="([^"]+)"/g)) elements.set(id, element());
  } } };
  const document = { readyState: 'complete', querySelector: () => main,
    createElement: element, getElementById: id => elements.get(id) };
  const window = { AlmNmaThresh: T };
  vm.runInNewContext(source, { document, window });
  const el = id => elements.get('thr-' + id);
  for (const [id, value] of Object.entries({ opt: 'max', rank: '1', tau2: '0', mcid: '0.2', mcidtype: 'decision' })) el(id).value = value;
  return { el, data(text) { el('data').value = (/^(study|studlab)/i.test(text) ? '' : text.includes(';') ? 'study;treat1;treat2;TE;seTE\n' : 'study,treat1,treat2,TE,seTE\n') + text; el('data').events.input(); },
    run() { el('run').events.click(); return window._almNmaThresh(); } };
}

test('1144 blocker 1: explicit control preserves MCID recommendations when renamed', () => {
  const p = panel();
  for (const reference of ['Placebo', 'APlacebo', 'A, <control>']) {
    p.data(`s1;Drug;${reference};0.5;0.1`);
    assert.ok(p.el('reference'), 'panel must offer a reference selector');
    p.el('reference').value = reference;
    const result = p.run();
    assert.ok(result, p.el('notice').innerHTML);
    assert.equal(result.fit.treatments[0], reference);
    assert.deepEqual(result.kstar, ['Drug']);
    p.el('reference').events.change();
    assert.equal(p.el('out').hidden, true);
    assert.equal(p.el('csv').disabled, true);
  }
});

test('1144 blocker 1: MCID decision requires a control and forgets a removed control', () => {
  const p = panel();
  p.data('s1,Drug,Placebo,0.5,0.1');
  assert.equal(p.run(), null, 'must not silently use the alphabetical treatment as control');
  assert.match(p.el('notice').innerHTML, /select.*reference/i);
  p.el('reference').value = 'Placebo';
  assert.deepEqual(p.run().kstar, ['Drug']);
  p.data('s1,Drug,NewControl,0.5,0.1');
  assert.equal(p.el('reference').value, '');
  assert.equal(p.run(), null);
});

test('1144 blocker 2: simultaneous crossing that preserves rank is not a threshold', () => {
  const result = T.analyse(triangle, { optMax: true, trtRank: 2 });
  assert.deepEqual(result.kstar, ['C']);
  for (const te of [-0.99, -1.01, -100]) {
    const shifted = triangle.map(r => ({ ...r, te: r.study === 's1' ? te : r.te }));
    assert.deepEqual(T.analyse(shifted, { optMax: true, trtRank: 2 }).kstar, ['C']);
  }
  assert.equal(result.points[0].lo, -Infinity);
  assert.equal(result.points[0].loNewKstar, null);
});

test('1144 blocker 2: simultaneous crossing names the actual next ranked treatment', () => {
  for (const optMax of [true, false]) for (const trtRank of [1, 3]) {
    const opts = { optMax, trtRank }, result = T.analyse(triangle, opts);
    const shifted = triangle.map(r => ({ ...r, te: r.study === 's1' ? -1.01 : r.te }));
    assert.ok(Math.abs(result.points[0].lo + 3) < 1e-12);
    assert.deepEqual(result.points[0].loNewKstar, T.analyse(shifted, opts).kstar);
  }
});

test('1144 blocker 2: skip an unchanged crossing and find the next real change, respecting subsets', () => {
  const input = triangle.concat({ study: 's4', t1: 'D', t2: 'A', te: -2, se: 1 });
  const opts = { optMax: true, trtRank: 2 };
  const result = T.analyse(input, opts);
  assert.ok(Math.abs(result.points[0].lo + 9) < 1e-12);
  assert.deepEqual(result.points[0].loNewKstar, ['D']);
  for (const [shift, expected] of [[-8.99, ['C']], [-9.01, ['D']]]) {
    const moved = input.map(r => ({ ...r, te: r.te + (r.study === 's1' ? shift : 0) }));
    assert.deepEqual(T.analyse(moved, opts).kstar, expected);
  }
  const subset = T.analyse(input, { ...opts, trtSub: ['A', 'B', 'C'] });
  assert.equal(subset.points[0].lo, -Infinity);
  assert.equal(subset.points[0].loNewKstar, null);
});

test('1144 blocker 3: R export retains the requested treatment subset', () => {
  const opts = { optMax: true, trtSub: ['A', 'B'] };
  const result = T.analyse(parse('s1,B,A,0.5,0.1\ns2,C,A,1,0.1').rows, opts);
  assert.deepEqual(result.kstar, ['B']);
  // Export must be an analysis snapshot, not an alias of caller-owned options.
  opts.trtSub.push('C');
  assert.match(T.rCode(result), /trt\.sub = c\("A", "B"\)/);
});

test('1144 blocker 4: CSV estimate header round-trips as three cells', () => {
  for (const reference of ['A, control', 'A "control"']) {
    const result = T.analyse(T.parse(`study;treat1;treat2;TE;seTE\ns1;Drug;${reference};0.5;0.1`).rows);
    const read = spawnSync('python', ['-c', 'import csv,io,json,sys; print(json.dumps(list(csv.reader(io.StringIO(sys.stdin.read())))))'],
      { input: T.csv(result), encoding: 'utf8' });
    assert.equal(read.status, 0, read.stderr);
    const lines = JSON.parse(read.stdout), header = lines.findIndex(r => r[0] === 'treatment');
    assert.deepEqual(lines[header], ['treatment', `effect_vs_${reference}`, 'se']);
    assert.ok(lines.slice(header + 1).every(r => r.length === 3));
  }
});

test('1144 edge: whitespace before only some comma delimiters is valid', () => {
  const result = parse('s1, B, A, 0.5,0.2');
  assert.deepEqual(result.rejected, []);
  assert.deepEqual(result.rows, [{ study: 's1', t1: 'B', t2: 'A', te: 0.5, se: 0.2 }]);
  assert.equal(parse('s1, B, A, 0,5, 0,2').rejected.length, 1);
});
