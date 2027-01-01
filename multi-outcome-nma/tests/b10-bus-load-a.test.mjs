// [B10-7] "A network entered in one page can be sent to the others through the shared study list."
// Only bucher, nma-global-inconsistency and bayesian-nma read the list. This lane gives multi-outcome-nma,
// cross-network and nmi a "Load from shared study list" control. Each must say what it loaded, say what the
// shared list cannot supply for that page, and refuse an empty or mismatched list with a visible message,
// leaving the page's data unchanged. No computed number is changed: the control only fills the input.
//
// The page code is the shipped inline script (hub/shared/tests/unit/helpers/page-vm.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage, text } from '../../hub/shared/tests/unit/helpers/page-vm.mjs';

const CMP = 'shared/ma-comparisons-v1.js';
const bus = o => ({ 'ma-comparisons-v1': JSON.stringify({ _schema: 'ma-comparisons-v1', _savedAt: '2026-01-01T00:00:00Z', ...o }) });
const OR = studies => bus({ effectMeasure: 'OR', studies });
const arm = (treatment, events, n) => ({ treatment, events, n });
// log odds ratio of x relative to r, by hand (no 0.5 correction: every cell is non-zero in these fixtures)
const lor = (x, r) => Math.log((x.events / (x.n - x.events)) / (r.events / (r.n - r.events)));
const lse = (x, r) => Math.sqrt(1 / x.events + 1 / (x.n - x.events) + 1 / r.events + 1 / (r.n - r.events));

const A1 = arm('A', 10, 100), B1 = arm('B', 20, 100);
const B2 = arm('B', 15, 90), A2 = arm('A', 12, 95);
const A3 = arm('A', 11, 80), C3 = arm('C', 25, 85), B3 = arm('B', 18, 82);
const NET = [
  { id: 'S1', arms: [A1, B1] },
  { id: 'S2', arms: [B2, A2] },          // arms listed B first
  { id: 'S3', arms: [A3, C3, B3] },      // three arms
  { id: 'S4', arms: [arm('B', 9, 70), arm('C', 14, 72)] },
];

const status = p => text(p.el('bus-status').textContent || p.el('bus-status').innerHTML);

// ---------------------------------------------------------------- multi-outcome-nma
const mo = storage => loadPage('multi-outcome-nma/index.html', { shared: [CMP, 'shared/multi-outcome-nma.js'], pick: s => s.includes('AlmMultiOutcomeNMA.fit'), storage });

test('multi-outcome-nma: an empty shared list is refused in words, and the studies box is left alone', () => {
  const p = mo({});
  p.el('src').value = 'KEEP';
  p.fire('btn-bus-load');
  assert.match(status(p), /shared study list is empty/i);
  assert.equal(p.el('src').value, 'KEEP');
});

test('multi-outcome-nma: a pairwise-only list (ma-studies-v1, no treatment labels) is refused as the wrong kind', () => {
  const p = mo({ 'ma-studies-v1': JSON.stringify({ _schema: 'ma-studies-v1', studies: [{ label: 'a', est: -0.2, se: 0.1 }] }) });
  p.el('src').value = 'KEEP';
  p.fire('btn-bus-load');
  assert.match(status(p), /no treatment labels/i);
  assert.equal(p.el('src').value, 'KEEP');
});

test('multi-outcome-nma: an HR list cannot be turned into contrasts and is refused naming HR', () => {
  const p = mo(bus({ effectMeasure: 'HR', studies: NET.slice(0, 2) }));
  p.el('src').value = 'KEEP';
  p.fire('btn-bus-load');
  assert.match(status(p), /HR/);
  assert.match(status(p), /refus|cannot|not/i);
  assert.equal(p.el('src').value, 'KEEP');
});

test('multi-outcome-nma: continuous pair without n is refused by study name, nothing loaded', () => {
  const p = mo(bus({ effectMeasure: 'MD', studies: [
    { id: 'NoN', arms: [{ treatment: 'A', mean: 5, sd: 2 }, { treatment: 'B', mean: 4, sd: 2, n: 30 }] }] }));
  p.el('src').value = 'KEEP';
  p.fire('btn-bus-load');
  assert.match(status(p), /NoN/);
  assert.equal(p.el('src').value, 'KEEP');
});

test('multi-outcome-nma: a study name with a comma cannot be written as a row and is refused', () => {
  const p = mo(OR([{ id: 'Smith, 2020', arms: [A1, B1] }, { id: 'S2', arms: [A2, B2] }]));
  p.el('src').value = 'KEEP';
  p.fire('btn-bus-load');
  assert.match(status(p), /Smith, 2020/);
  assert.equal(p.el('src').value, 'KEEP');
});

test('multi-outcome-nma: loads outcome 1 only, with correct sign and a hub row set for the 3-arm study, and says outcomes 2+ are missing', () => {
  const p = mo(OR(NET));
  p.fire('btn-bus-load');
  const lines = p.el('src').value.trim().split('\n').map(l => l.split(/\s*,\s*/));
  const get = id => lines.filter(l => l[0] === id);
  // the page reads y as trtB relative to trtA
  const s1 = get('S1')[0];
  assert.deepEqual(s1.slice(0, 3), ['S1', 'A', 'B']);
  assert.ok(Math.abs(Number(s1[3]) - lor(B1, A1)) < 1e-12, s1.join());
  assert.ok(Math.abs(Number(s1[4]) - lse(B1, A1)) < 1e-12);
  const s2 = get('S2')[0];                    // listed B first: first arm B is trtA, y = A relative to B
  assert.deepEqual(s2.slice(0, 3), ['S2', 'B', 'A']);
  assert.ok(Math.abs(Number(s2[3]) - lor(A2, B2)) < 1e-12, s2.join());
  const s3 = get('S3');                       // k-1 rows sharing the first arm; no all-pairs rows
  assert.equal(s3.length, 2);
  assert.ok(s3.every(l => l[1] === 'A'));
  assert.ok(lines.every(l => l.length === 5), 'one outcome: id, trtA, trtB, y, se');
  const st = status(p);
  assert.match(st, /outcome 1/i);
  assert.match(st, /outcome 2/i);
  assert.match(st, /not in the shared (study )?list/i);
  assert.match(st, /log odds ratio|log OR/i);
  assert.match(st, /4 studies/);
});

test('multi-outcome-nma: the loaded rows fit (the control changes only the input)', () => {
  const p = mo(OR(NET));
  p.fire('btn-bus-load');
  p.fire('btn-run');
  const fit = p.ctx.__almLastMultiOutcomeNMA();
  assert.ok(fit && fit.ok, JSON.stringify(fit));
  assert.equal(fit.K, 1);
});

// ---------------------------------------------------------------- cross-network
const cn = storage => loadPage('cross-network/index.html', { shared: [CMP, 'shared/ma-core.js', 'shared/cross-network-synthesis.js'], pick: s => s.includes('AlmCrossNetwork.fit'), storage });
const DEFAULT_SRC = 'A_vs_B, -0.30, 0.020, rct';

test('cross-network: an empty shared list is refused, evidence box unchanged', () => {
  const p = cn({});
  p.el('src').value = DEFAULT_SRC; p.el('bus-design').value = 'rct';
  p.fire('btn-bus-load');
  assert.match(status(p), /shared study list is empty/i);
  assert.equal(p.el('src').value, DEFAULT_SRC);
});

test('cross-network: a pairwise-only list is refused as the wrong kind', () => {
  const p = cn({ 'ma-studies-v1': JSON.stringify({ _schema: 'ma-studies-v1', studies: [{ label: 'a', est: -0.2, se: 0.1 }] }) });
  p.el('src').value = DEFAULT_SRC; p.el('bus-design').value = 'rct';
  p.fire('btn-bus-load');
  assert.match(status(p), /no treatment labels/i);
  assert.equal(p.el('src').value, DEFAULT_SRC);
});

test('cross-network: the list does not record study design, so loading without a chosen design is refused (no design is invented)', () => {
  const p = cn(OR(NET));
  p.el('src').value = DEFAULT_SRC; p.el('bus-design').value = '';
  p.fire('btn-bus-load');
  assert.match(status(p), /choose/i);
  assert.match(status(p), /rct/);
  assert.equal(p.el('src').value, DEFAULT_SRC);
});

test('cross-network: loads two-arm studies as contrast rows with the chosen design; names the multi-arm study it left out', () => {
  const p = cn(OR(NET));
  p.el('bus-design').value = 'obs';
  p.fire('btn-bus-load');
  const lines = p.el('src').value.trim().split('\n').map(l => l.split(/\s*,\s*/));
  assert.equal(lines.length, 3, 'S1, S2, S4 (S3 has three arms)');
  assert.ok(lines.every(l => l.length === 4 && l[3] === 'obs'));
  const ab = lines.filter(l => l[0] === 'A_vs_B');
  assert.equal(ab.length, 2);
  // label A_vs_B = A relative to B, whichever way the study listed its arms
  assert.ok(ab.some(l => Math.abs(Number(l[1]) - lor(A1, B1)) < 1e-12 && Math.abs(Number(l[2]) - lse(A1, B1) ** 2) < 1e-12));
  assert.ok(ab.some(l => Math.abs(Number(l[1]) - lor(A2, B2)) < 1e-12), 'S2 listed B first is flipped to A relative to B');
  assert.ok(lines.some(l => l[0] === 'B_vs_C'));
  const st = status(p);
  assert.match(st, /3 (two-arm )?studies/);
  assert.match(st, /S3/);
  assert.match(st, /multi-arm|three arms|more than two arms/i);
  assert.match(st, /obs/);
});

test('cross-network: loaded rows run and give a table row per contrast', () => {
  const p = cn(OR(NET));
  p.el('bus-design').value = 'rct';
  p.fire('btn-bus-load');
  p.fire('btn-run');
  const r = p.ctx.__almLastCrossNetwork();
  assert.ok(r && r.contrasts && r.contrasts.A_vs_B, 'fit ran');
  assert.equal(r.contrasts.A_vs_B.k_rct, 2);
});

// ---------------------------------------------------------------- nmi
const nm = storage => loadPage('nmi/index.html', { shared: [CMP, 'shared/ma-core.js', 'shared/nma-multiarm-v1.js', 'shared/nmi.js'], pick: s => s.includes('AlmNMI.fit'), storage });

test('nmi: an empty shared list is refused, table unchanged', () => {
  const p = nm({});
  const before = JSON.stringify(p.ctx.rows);
  p.fire('btn-bus-load');
  assert.match(status(p), /shared study list is empty/i);
  assert.equal(JSON.stringify(p.ctx.rows), before);
});

test('nmi: a pairwise-only list is refused as the wrong kind', () => {
  const p = nm({ 'ma-studies-v1': JSON.stringify({ _schema: 'ma-studies-v1', studies: [{ label: 'a', est: -0.2, se: 0.1, group: 'x' }] }) });
  const before = JSON.stringify(p.ctx.rows);
  p.fire('btn-bus-load');
  assert.match(status(p), /no treatment labels/i);
  assert.equal(JSON.stringify(p.ctx.rows), before);
});

test('nmi: loads study names and treatments, leaves every subgroup cell blank (none invented), and says what is missing', () => {
  const p = nm(OR(NET));
  p.fire('btn-bus-load');
  const rows = p.ctx.rows;
  const byS = id => rows.filter(r => r.s === id);
  assert.equal(byS('S1')[0].t1, 'A'); assert.equal(byS('S1')[0].t2, 'B');
  assert.equal(byS('S3').length, 2, 'three arms: two contrasts against the first arm');
  assert.equal(rows.length, 5);
  for (const r of rows) for (const k of ['xa', 'ea', 'sa', 'xb', 'eb', 'sb']) assert.equal(r[k], '', `${r.s}.${k} must stay blank`);
  const st = status(p);
  assert.match(st, /subgroup/i);
  assert.match(st, /not in the shared (study )?list/i);
  assert.match(st, /fill|enter|type/i);
  assert.match(st, /4 studies/);
});

test('nmi: a list with a study of fewer than two usable arms is refused', () => {
  const p = nm(bus({ effectMeasure: 'OR', studies: [{ id: 'X', arms: [A1] }] }));
  const before = JSON.stringify(p.ctx.rows);
  p.fire('btn-bus-load');
  assert.match(status(p), /refus|cannot|not/i);
  assert.equal(JSON.stringify(p.ctx.rows), before);
});

for (const [name, load] of [['multi-outcome-nma', mo], ['cross-network', cn], ['nmi', nm]]) {
  test(`${name}: duplicate studies/arms and whitespace cannot silently merge imported rows`, () => {
    for (const studies of [
      [{ id: 'dup', arms: [A1, B1] }, { id: 'dup', arms: [A2, B2] }],
      [{ id: 'dupArm', arms: [A1, B1, B2] }],
      [{ id: 'space', arms: [A1, { ...B1, treatment: ' A ' }] }],
    ]) {
      const p = load(OR(studies));
      p.el('src').value = 'KEEP'; p.el('bus-design').value = 'rct';
      const before = JSON.stringify(p.ctx.rows);
      p.fire('btn-bus-load');
      assert.match(status(p), /nothing was loaded/i);
      assert.equal(p.el('src').value, 'KEEP');
      assert.equal(JSON.stringify(p.ctx.rows), before);
    }
  });
  test(`${name}: legitimate object-property names are imported`, () => {
    const p = load(OR([{ id: 'constructor', arms: [arm('__proto__', 10, 100), arm('toString', 20, 100)] }]));
    p.el('bus-design').value = 'rct';
    p.fire('btn-bus-load');
    assert.match(status(p), /Loaded 1 stud|Loaded 1 two-arm stud/);
  });
}

test('cross-network: ambiguous joined treatment names leave the evidence unchanged', () => {
  const p = cn(OR([
    { id: 'one', arms: [arm('A', 10, 100), arm('B_vs_C', 20, 100)] },
    { id: 'two', arms: [arm('A_vs_B', 10, 100), arm('C', 20, 100)] },
  ]));
  p.el('src').value = 'KEEP'; p.el('bus-design').value = 'rct';
  p.fire('btn-bus-load');
  assert.match(status(p), /same contrast label/);
  assert.equal(p.el('src').value, 'KEEP');
});

for (const [name, load] of [['multi-outcome-nma', mo], ['cross-network', cn]]) {
  test(`${name}: unsupported scales, invalid arms, unsafe names and unusable SEs preserve input`, () => {
    for (const storage of [
      bus({ effectMeasure: 'RD', studies: NET }),
      OR([{ id: 'invalid', arms: [arm('A', 101, 100), B1] }]),
      OR([{ id: '#comment', arms: [A1, B1] }]),
      OR([{ id: 'newline', arms: [A1, arm('B\nC', 20, 100)] }]),
      bus({ effectMeasure: 'MD', studies: [{ id: 'noVariance', arms: [{ treatment: 'A', mean: 5, sd: 1e-200, n: 30 }, { treatment: 'B', mean: 4, sd: 1e-200, n: 30 }] }] }),
      bus({ effectMeasure: 'MD', studies: [{ id: 'NoN', arms: [{ treatment: 'A', mean: 5, sd: 2 }, { treatment: 'B', mean: 4, sd: 2, n: 30 }] }] }),
    ]) {
      const p = load(storage);
      p.el('src').value = 'KEEP'; p.el('bus-design').value = 'rct';
      p.fire('btn-bus-load');
      assert.match(status(p), /nothing was loaded/i);
      assert.equal(p.el('src').value, 'KEEP');
    }
  });
}

const reference = readFileSync(new URL('./shared-list-reference.csv', import.meta.url), 'utf8')
  .trim().split(/\r?\n/).slice(1).map(l => l.replaceAll('"', '').split(','));
for (const [id, te, se, variance] of reference) {
  test(`R 4.6.0: ${id} imported values, orientation and two-study fitted effects`, () => {
    const scale = id.split('-')[0];
    const arms = ['MD', 'SMD'].includes(scale)
      ? [{ treatment: 'A', mean: 5, sd: 2, n: 30 }, { treatment: 'B', mean: 4, sd: 3, n: 40 }]
      : [arm('A', id.endsWith('-zero') ? 0 : 10, 100), arm('B', id.endsWith('-zero') ? 12 : 20, 100)];
    const storage = bus({ effectMeasure: scale, studies: [{ id: 'R1', arms }, { id: 'R2', arms: [...arms].reverse() }] });
    const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-11, `${actual} vs R ${expected}`);
    const m = mo(storage); m.fire('btn-bus-load');
    const rows = m.el('src').value.split('\n').map(l => l.split(', '));
    close(+rows[0][3], -te); close(+rows[1][3], +te); close(+rows[0][4], +se);
    const mf = m.ctx.__almLastMultiOutcomeNMA();
    assert.ok(mf.ok, mf.error);
    close(mf.effects[0].B.estimate, -te); close(mf.effects[0].B.se, se / Math.sqrt(2));
    const c = cn(storage); c.el('bus-design').value = 'rct'; c.fire('btn-bus-load');
    for (const l of c.el('src').value.split('\n')) {
      const row = l.split(', '); assert.equal(row[0], 'A_vs_B');
      close(+row[1], +te); close(+row[2], +variance);
    }
    const cf = c.ctx.__almLastCrossNetwork().contrasts.A_vs_B;
    close(cf.mu_synthesis, +te); close(cf.se_synthesis, se / Math.sqrt(2));
  });
}
