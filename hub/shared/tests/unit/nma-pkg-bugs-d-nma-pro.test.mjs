// Pinning tests, lane D: NMA Pro v8.0 (nma-pro-v2/nma-pro-v8.0.html) against classes of fault reported in the
// 23 Dec audits of gemtc, netmeta/meta and multinma. On these inputs the page does not show the fault; the tests
// keep it that way. Every test runs the page's own main script (node:vm), not a copy of its maths.
// Class ids: gemtc register B01 (arm/row order), B03 (treatment-name prefixes), G01 (multi-arm), G02 (scale),
// I01 (zero events), I02/I03 (study ids with gaps), N02 (all studies three-arm); multinma rows 13, 43-47 (special
// characters in names), 20 (one study), 58 (single-arm / self comparison), 88 (Inf values).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadNmaPro, countsRow, effectRow } from './helpers/nma-pro-vm.mjs';

const get = loadNmaPro();
const F = get('FrequentistNMA');
const OPT = { reference: 'A', effectMeasure: 'SMD', estimator: 'DL', smallStudyCorrection: 'none', predictionIntervals: false };
const fit = (rows, o = {}) => F.analyze(rows, { ...OPT, ...o });
const eff = (r, t) => r.effects.effects[t];
const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b}`);
const flip = s => ({ ...s, treatment1: s.treatment2, treatment2: s.treatment1, yi: -s.yi });
const flipCounts = s => ({ ...s, treatment1: s.treatment2, events1: s.events2, n1: s.n2, treatment2: s.treatment1, events2: s.events1, n2: s.n1 });

const NET = [effectRow('s1', 'B', 'A', -0.5, 0.2), effectRow('s2', 'C', 'A', -1.0, 0.25), effectRow('s3', 'C', 'B', -0.4, 0.2),
  effectRow('s4', 'B', 'A', -0.6, 0.3), effectRow('s5', 'D', 'C', 0.3, 0.2), effectRow('s6', 'D', 'A', -0.8, 0.3), effectRow('s7', 'C', 'A', -0.7, 0.2)];
const COUNTS = [countsRow('c1', 'B', 12, 100, 'A', 20, 100), countsRow('c2', 'C', 8, 100, 'A', 22, 100), countsRow('c3', 'C', 9, 100, 'B', 14, 100),
  countsRow('c4', 'B', 15, 120, 'A', 25, 120), countsRow('c5', 'D', 11, 90, 'C', 9, 90), countsRow('c6', 'D', 10, 80, 'A', 18, 80)];

test('B01 row order and row direction: effect + SE rows give the same estimates, SEs, tau2 and Q', () => {
  const base = fit(NET);
  const variants = { reversed: NET.slice().reverse(), 'every row flipped': NET.map(flip), 'odd rows flipped': NET.map((s, i) => (i % 2 ? flip(s) : s)),
    shuffled: [3, 0, 6, 2, 5, 1, 4].map(i => NET[i]) };
  for (const [what, rows] of Object.entries(variants)) {
    const r = fit(rows);
    for (const t of ['B', 'C', 'D']) { close(eff(r, t).estimate, eff(base, t).estimate, 1e-10, `${t} vs A, ${what}`); close(eff(r, t).se, eff(base, t).se, 1e-10, `SE ${t}, ${what}`); }
    close(r.tau2, base.tau2, 1e-10, `tau2, ${what}`); close(r.heterogeneity.Q, base.heterogeneity.Q, 1e-9, `Q, ${what}`);
  }
});

test('B01 arm order in count rows: swapping the two arms of a row changes nothing (OR, RR, RD)', () => {
  for (const effectMeasure of ['OR', 'RR', 'RD']) {
    const base = fit(COUNTS, { effectMeasure });
    const r = fit(COUNTS.map((s, i) => (i % 2 ? s : flipCounts(s))), { effectMeasure });
    for (const t of ['B', 'C', 'D']) { close(eff(r, t).estimate, eff(base, t).estimate, 1e-10, `${effectMeasure} ${t} vs A`); close(eff(r, t).se, eff(base, t).se, 1e-10, `${effectMeasure} SE ${t}`); }
  }
});

test('B01 "B vs A" is exactly minus "A vs B" when the reference changes', () => {
  const a = fit(NET, { reference: 'A' }), b = fit(NET, { reference: 'B' });
  close(eff(b, 'A').estimate, -eff(a, 'B').estimate, 1e-10, 'A vs B = -(B vs A)');
  close(eff(b, 'A').se, eff(a, 'B').se, 1e-10, 'same SE');
  close(eff(b, 'C').estimate, eff(a, 'C').estimate - eff(a, 'B').estimate, 1e-10, 'C vs B = (C vs A) - (B vs A)');
});

test('league table: the cell in row R, column C is R minus C, and agrees with the effects against the reference', () => {
  const r = fit(NET);
  const L = r.leagueTable, idx = t => Array.from(L.treatments).indexOf(t);
  for (const t of ['B', 'C', 'D']) {
    close(L.table[idx(t)][idx('A')].estimate, eff(r, t).estimate, 1e-12, `${t} row, A column`);
    close(L.table[idx('A')][idx(t)].estimate, -eff(r, t).estimate, 1e-12, `A row, ${t} column`);
    close(L.table[idx(t)][idx('A')].se, eff(r, t).se, 1e-12, `SE ${t} vs A`);
  }
  close(L.table[idx('C')][idx('B')].estimate, eff(r, 'C').estimate - eff(r, 'B').estimate, 1e-12, 'C row, B column');
});

test('B03 treatment names that are prefixes of one another stay distinct', () => {
  for (const names of [['Drug', 'Drug A', 'Drug AB', 'Drug ABC'], ['I', 'II', 'III', 'IV'], ['1', '10', '100', '11'], ['TNF', 'TNFplus', 'TNF plus', 'T']]) {
    const map = Object.fromEntries(['A', 'B', 'C', 'D'].map((k, i) => [k, names[i]]));
    const r = fit(NET.map(s => ({ ...s, treatment1: map[s.treatment1], treatment2: map[s.treatment2] })), { reference: map.A });
    const base = fit(NET);
    assert.equal(Array.from(r.treatments).length, 4, names.join(' | '));
    for (const t of ['B', 'C', 'D']) close(eff(r, map[t]).estimate, eff(base, t).estimate, 1e-10, `${map[t]} vs ${map.A}`);
  }
});

test('names with : [ ] _ , quotes, slashes, HTML and non-Latin letters stay distinct and give the same fit', () => {
  const map = { A: 'a:b', B: 'a[1]', C: 'a_b, "c"', D: '<b>α/β</b>' };
  const r = fit(NET.map(s => ({ ...s, treatment1: map[s.treatment1], treatment2: map[s.treatment2] })), { reference: map.A });
  const base = fit(NET);
  for (const t of ['B', 'C', 'D']) { close(eff(r, map[t]).estimate, eff(base, t).estimate, 1e-10, map[t]); close(eff(r, map[t]).se, eff(base, t).se, 1e-10, 'SE ' + map[t]); }
});

test('I02/I03 study names that are numbers with gaps, or sort differently as text, do not move rows between studies', () => {
  const base = fit(NET);
  for (const ids of [['1', '2', '4', '7', '8', '15', '16'], ['1', '10', '2', '20', '3', '30', '100'], [1, 2, 4, 7, 8, 15, 16]]) {
    const r = fit(NET.map((s, i) => ({ ...s, name: ids[i] })));
    for (const t of ['B', 'C', 'D']) close(eff(r, t).estimate, eff(base, t).estimate, 1e-10, `${t}, ids ${ids.join(',')}`);
  }
});

test('I01 one zero cell, Haldane 0.5: log OR and variance equal the closed form, whichever arm is first', () => {
  // 10/100 vs 0/50 with 0.5 in every cell: log((10.5/90.5) / (0.5/50.5)), 1/10.5 + 1/90.5 + 1/0.5 + 1/50.5
  const y = Math.log((10.5 / 90.5) / (0.5 / 50.5)), v = 1 / 10.5 + 1 / 90.5 + 1 / 0.5 + 1 / 50.5;
  const a = F.calcEffects([countsRow('z', 'T', 10, 100, 'C', 0, 50)], 'OR', 'haldane')[0];
  const b = F.calcEffects([countsRow('z', 'C', 0, 50, 'T', 10, 100)], 'OR', 'haldane')[0];
  close(a.yi, y, 1e-12, 'log OR'); close(a.vi, v, 1e-12, 'variance'); close(b.yi, -y, 1e-12, 'log OR, arms swapped'); close(b.vi, v, 1e-12, 'variance, arms swapped');
});

test('G02 SMD rows: multiplying both arms by 1000 or adding 5000 does not change the network', () => {
  const arm = (name, t1, m1, s1, n1, t2, m2, s2, n2) => ({ name, treatment1: t1, mean1: m1, sd1: s1, n1, treatment2: t2, mean2: m2, sd2: s2, n2, events1: '', events2: '', yi: '', se: '', vi: '' });
  const rows = k => [arm('s1', 'B', 8.5 * k[0] + k[1], 3 * k[0], 60, 'A', 10 * k[0] + k[1], 3.2 * k[0], 60), arm('s2', 'C', 7.8 * k[0] + k[1], 2.9 * k[0], 50, 'A', 10.2 * k[0] + k[1], 3.1 * k[0], 50),
    arm('s3', 'C', 8.0 * k[0] + k[1], 3 * k[0], 55, 'B', 8.8 * k[0] + k[1], 3 * k[0], 55), arm('s4', 'B', 8.9 * k[0] + k[1], 3.3 * k[0], 70, 'A', 9.9 * k[0] + k[1], 3 * k[0], 70)];
  const base = fit(rows([1, 0]));
  assert.ok(Math.abs(eff(base, 'B').estimate) > 0.1, 'the network has a non-trivial effect');
  for (const k of [[1000, 0], [1, 5000], [0.001, -3]]) {
    const r = fit(rows(k));
    for (const t of ['B', 'C']) { close(eff(r, t).estimate, eff(base, t).estimate, 1e-9, `${t}, x${k[0]} +${k[1]}`); close(eff(r, t).se, eff(base, t).se, 1e-9, `SE ${t}`); }
  }
});

test('G01/N02 a network made only of complete three-arm studies recovers its effects, in any row order and direction', () => {
  // exact data: B = 0, C = 3 against A; each study gives all three contrasts with consistent values
  const st = (n, se) => [effectRow(n, 'B', 'A', 0, se), effectRow(n, 'C', 'A', 3, se), effectRow(n, 'C', 'B', 3, se)];
  const rows = [...st('m1', 0.2), ...st('m2', 0.3), ...st('m3', 0.25)];
  for (const [what, d] of Object.entries({ 'as typed': rows, reversed: rows.slice().reverse(), flipped: rows.map((s, i) => (i % 2 ? flip(s) : s)) })) {
    const r = fit(d);
    close(eff(r, 'B').estimate, 0, 1e-9, `B vs A, ${what}`); close(eff(r, 'C').estimate, 3, 1e-9, `C vs A, ${what}`);
  }
  const a = fit(rows), b = fit(rows.map(flip).reverse());
  close(eff(b, 'C').se, eff(a, 'C').se, 1e-10, 'SE of C vs A does not depend on the direction of the rows of a three-arm study');
});

test('count rows of a three-arm study: 2 of its 3 comparisons give the same fit as all 3 (arms are rebuilt from counts)', () => {
  const m = [countsRow('m', 'B', 10, 100, 'A', 20, 100), countsRow('m', 'C', 6, 100, 'A', 20, 100), countsRow('m', 'C', 6, 100, 'B', 10, 100)];
  const two = COUNTS.slice(0, 4);
  const o = { effectMeasure: 'OR', estimator: 'FE' };
  const full = fit([...two, ...m], o), star = fit([...two, m[0], m[1]], o), chain = fit([...two, m[0], m[2]], o);
  // netmeta 3.4-0, pairwise() then netmeta(common = TRUE): B -0.6707320396 (0.2105021721), C -1.21759136 (0.2778507661)
  close(eff(full, 'B').estimate, -0.6707320396, 1e-9, 'B vs A'); close(eff(full, 'B').se, 0.2105021721, 1e-9, 'SE B');
  close(eff(full, 'C').estimate, -1.21759136, 1e-8, 'C vs A'); close(eff(full, 'C').se, 0.2778507661, 1e-9, 'SE C');
  for (const r of [star, chain]) { close(eff(r, 'B').estimate, eff(full, 'B').estimate, 1e-10, 'B'); close(eff(r, 'C').se, eff(full, 'C').se, 1e-10, 'SE C'); }
});

test('multinma 20: a single study gives its own effect, with a random-effects estimator selected', () => {
  const r = fit([effectRow('only', 'B', 'A', -0.5, 0.2)], { estimator: 'REML' });
  close(eff(r, 'B').estimate, -0.5, 1e-12, 'estimate'); close(eff(r, 'B').se, 0.2, 1e-12, 'SE'); assert.equal(r.tau2, 0);
});

test('multinma 58/88: at import a self comparison is refused, and Inf, zero or negative SE rows do not enter the fit', () => {
  const imp = get('importCSV');
  const a = imp('study,treat1,treat2,yi,se\ns1,A,A,0.5,0.2\ns2,A,B,Inf,0.2\ns3,A,B,0.4,0\ns4,A,B,0.4,-0.1\ns5,A,B,0.4,0.2\ns6,B,C,0.1,0.2\n');
  const names = Array.from(a.studies).map(s => s.name);
  assert.equal(names.includes('s1'), false, 'the A vs A row is not imported');
  assert.match(JSON.stringify(a.errors) + JSON.stringify(a.warnings) + JSON.stringify(a.dropped), /different/i);
  const r = F.analyze(Array.from(a.studies), { ...OPT, reference: 'B' });
  close(eff(r, 'A').estimate, 0.4, 1e-12, 'A vs B comes from s5 alone'); close(eff(r, 'A').se, 0.2, 1e-12, 'SE from s5 alone');
  assert.equal(Array.from(r.processed).length, 2, 'only s5 and s6 are analysed');
});

test('a disconnected network is refused with the treatments named, not fitted', () => {
  assert.throws(() => fit([...NET, effectRow('x', 'Y', 'Z', 0.2, 0.2)]), e => /disconnected/i.test(e.message) && /"Y"/.test(e.message) && /"Z"/.test(e.message));
});
