// Treatment names that contain ":" must not merge two designs.
//
// Class: labels that differ only in punctuation are merged (reported for multinma, rows 13/14 of the 23 Dec 2026
// audit: studies or treatments whose names differ only by ":" "[" "]" versus "_"). The nma page named a design by
// its treatments joined with ":", so "X:Y" + "Z" and "X" + "Y:Z" were both design "X:Y:Z":
//   - netmetabin panel (Mantel-Haenszel / non-central hypergeometric): the studies of two different comparisons
//     were pooled as one design and every estimate changed, with no message;
//   - net heat panel: 5 designs instead of 6, and a different decomposition of Q;
//   - comparison-adjusted funnel: two comparisons shared one key (colour, shape and the count in the caption).
// Reference: the same network with those two treatments renamed P and Q (no ":"), which is the same data.
// netmeta itself changes its separator (sep.trts) when a label contains ":"; the page now follows that rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.AlmNmaMultiarm = require('../../../../shared/nma-multiarm-v1.js');
globalThis.AlmTail = require('../../../../shared/upper-tail.js');
require('../../../../nma/displays-panel.js');
require('../../../../nma/netheat-panel.js');
require('../../../../nma/netmetabin-panel.js');
const D = globalThis.AlmNmaDisplays, H = globalThis.AlmNetHeat, NB = globalThis.AlmNetBin;

const NAMES = { P: 'X:Y', Q: 'Y:Z' };
const ren = t => NAMES[t] || t;

// ---- netmetabin ----
const ARMS = [['s1', 'P', 10, 100], ['s1', 'Z', 20, 100], ['s2', 'X', 10, 100], ['s2', 'Q', 40, 100],
  ['s3', 'X', 10, 100], ['s3', 'Z', 15, 100], ['s4', 'P', 10, 100], ['s4', 'Q', 15, 100]];
const armText = f => ARMS.map(a => [a[0], f(a[1]), a[2], a[3]].join(',')).join('\n');
function bin(text, method) {
  const p = NB.parse(text);
  assert.deepEqual(p.errors, []);
  const r = NB.fit(p.arms, { method });
  assert.equal(r.ok, true, r.reason);
  return r;
}
for (const method of ['MH', 'NCH']) {
  test(`netmetabin ${method}: "X:Y" v "Z" and "X" v "Y:Z" stay two designs`, () => {
    const ctl = bin(armText(t => t), method), col = bin(armText(ren), method);
    assert.equal(ctl.nDesigns, 4);
    assert.equal(col.nDesigns, 4, 'designs with ":" in the names');
    for (const a of ctl.trts) for (const b of ctl.trts) {
      const i = ctl.trts.indexOf(a), j = ctl.trts.indexOf(b), i2 = col.trts.indexOf(ren(a)), j2 = col.trts.indexOf(ren(b));
      assert.ok(Math.abs(ctl.TE[i][j] - col.TE[i2][j2]) < 1e-12, `${method} TE ${a} v ${b}: ${ctl.TE[i][j]} vs ${col.TE[i2][j2]}`);
      assert.ok(Math.abs(ctl.seTE[i][j] - col.seTE[i2][j2]) < 1e-12, `${method} seTE ${a} v ${b}`);
    }
  });
}
test('netmetabin: a study or treatment called "constructor" is data, not Object.prototype', () => {
  const plain = bin('s1,A,3,100\ns1,B,5,100\ns2,A,0,100\ns2,B,12,100\ns3,A,4,90\ns3,C,9,90\ns4,B,4,90\ns4,C,9,90', 'MH');
  const odd = bin('constructor,toString,3,100\nconstructor,B,5,100\ns2,toString,0,100\ns2,B,12,100\ns3,toString,4,90\ns3,C,9,90\ns4,B,4,90\ns4,C,9,90', 'MH');
  const i = plain.trts.indexOf('A'), j = plain.trts.indexOf('C'), i2 = odd.trts.indexOf('toString'), j2 = odd.trts.indexOf('C');
  assert.ok(Math.abs(plain.TE[i][j] - odd.TE[i2][j2]) < 1e-12);
  assert.ok(Math.abs(plain.seTE[i][j] - odd.seTE[i2][j2]) < 1e-12);
});

// ---- net heat and funnel ----
const CONTRASTS = [['s1', 'P', 'Z', 0.5, 0.2], ['s2', 'X', 'Q', 0.9, 0.25], ['s3', 'X', 'Z', 0.2, 0.22],
  ['s4', 'P', 'Q', 0.1, 0.3], ['s5', 'X', 'P', 0.3, 0.3], ['s6', 'Q', 'Z', 0.4, 0.3]];
const rows = f => CONTRASTS.map(r => ({ study: r[0], t1: f(r[1]), t2: f(r[2]), est: r[3], se: r[4] }));
const trtsOf = rs => [...new Set(rs.flatMap(r => [r.t1, r.t2]))].sort();

test('net heat: six comparisons are six designs whatever the names', () => {
  const a = rows(t => t), b = rows(ren);
  const ctl = H.heat(a, trtsOf(a), {}), col = H.heat(b, trtsOf(b), {});
  assert.equal(ctl.nDesigns, 6);
  assert.equal(col.nDesigns, 6);
  const total = h => h.Qinc.reduce((s, v) => s + v, 0);
  assert.ok(Math.abs(total(ctl) - total(col)) < 1e-9, `sum of design contributions to Q: ${total(ctl)} vs ${total(col)}`);
  const sorted = h => h.Qinc.slice().sort((x, y) => x - y);
  sorted(ctl).forEach((v, k) => assert.ok(Math.abs(v - sorted(col)[k]) < 1e-9, `design contribution ${k}`));
  assert.equal(new Set(col.krahn.designs.map(d => d.name)).size, 6);
});

test('funnel: six comparisons keep six keys; labels use a separator that is in no name', () => {
  const o = D.analyse(rows(ren), { model: 'common' });
  assert.equal(o.funnel.comparisons.length, 6);
  assert.equal(D.sepFor(['X', 'X:Y', 'Y:Z', 'Z']), '-');
  assert.equal(D.sepFor(['A', 'B']), ':');
  assert.equal(D.sepFor(['a:b', 'c-d']), '_');
  assert.throws(() => D.sepFor(['a:b-c_d/e+f.g|h*i', 'B']), /every separator/);
  // unchanged when no name holds ":"
  assert.deepEqual(D.analyse(rows(t => t), { model: 'common' }).funnel.comparisons, ['P:Q', 'P:X', 'P:Z', 'Q:X', 'Q:Z', 'X:Z']);
});
