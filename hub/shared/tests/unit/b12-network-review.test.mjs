// B12 network review: multi-outcome-nma, nmi, cross-design.
//
// R oracles (R 4.6.0, metafor 5.x, netmeta 3.7.0), run on 2026-12-11:
//
// 1. multi-outcome-nma. Every pair of rows of one study gets +tau^2/2 between-study covariance,
//    which is right only when all rows share one arm. A 3-arm study entered as A-B, B-C needs
//    -tau^2/2 (page B -0.3246 SE 0.0990 vs correct GLS -0.3533 SE 0.1048), and all three pairs
//    (A-B, A-C, B-C) count the same data more than once (SEs ~10% too small). Both are refused,
//    naming the study; the shared-first-arm entry still fits.
// 2. nmi. A study whose two subgroups have the same effect-modifier level used subgroup 1 only.
//    rma(yi, vi, method = "FE") on the two subgroups: 1.06454680535 (SE 0.212780363080); then
//    netmeta common: A->B 0.951311828440 (0.160922482830), B->C 0.348688171560 (0.240323930656).
// 3. cross-design. The power prior's tau^2 took the observational studies at full weight for any
//    alpha > 0. Now the generalised-Q moment estimator with weights a_i / v_i
//    (rma(y, v, weights = a / v, method = "GENQ")), mu and SE with weights a_i / (v_i + tau^2):
//      alpha 1e-6: tau2 0, mu -0.353999101463, SE 0.066764097615
//      alpha 0.01: tau2 0, mu -0.362885811023, SE 0.066255662754
//      alpha 0.5 : tau2 0.079791815475, mu -0.531524392189, SE 0.119034865182
//      alpha 1   : tau2 0.079889191890, mu -0.627549700116, SE 0.104067345239 (= naive DL)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const MO = require('../../../../shared/multi-outcome-nma.js');
globalThis.AlmMaCore = require('../../../../shared/ma-core.js');
globalThis.AlmNmaMultiarm = require('../../../../shared/nma-multiarm-v1.js');
const NMI = require('../../../../shared/nmi.js');
const CD = require('../../../../shared/cross-design.js');

const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) < tol, `${what}: ${a} vs ${b}`);

// ---------------------------------------------------------------- multi-outcome-nma
const BASE = [['S1', 'A', 'B', -0.30, 0.10], ['S2', 'A', 'B', -0.05, 0.11], ['S3', 'A', 'C', -0.45, 0.12], ['S4', 'A', 'C', -0.80, 0.14],
  ['S5', 'B', 'C', -0.15, 0.11], ['S6', 'B', 'C', 0.20, 0.12], ['S7', 'A', 'B', -0.60, 0.11]];
function studies(rows) {
  const by = {}, order = [];
  for (const r of rows) { if (!by[r[0]]) { by[r[0]] = []; order.push(r[0]); } by[r[0]].push({ trtA: r[1], trtB: r[2], outcomes: [{ yi: r[3], sei: r[4] }] }); }
  return order.map(id => ({ id, contrasts: by[id] }));
}

// Round 4: rows that share one arm in any position are turned so the shared arm comes first (B, A is A, B with the
// sign changed) and fitted; main accepted shared-second-arm rows. A chain A-B, B-C shares B: as B-A, B-C it gets the
// +tau^2/2 of a shared arm, which is the correct GLS of the oracle above (-0.3533, SE 0.1048). Only rows with no single
// common arm are refused.
const D8 = [['S8', 'A', 'D', -0.10, 0.20]];
test('multi-outcome-nma: multi-arm rows sharing one arm in any position fit as the shared-first entry; no common arm is refused', () => {
  const hub = MO.fit(studies(BASE.concat([['M', 'A', 'B', -0.20, 0.12], ['M', 'A', 'C', -0.50, 0.13]])), ['A', 'B', 'C'], { K: 1 });
  const second = MO.fit(studies(BASE.concat([['M', 'B', 'A', 0.20, 0.12], ['M', 'C', 'A', 0.50, 0.13]])), ['A', 'B', 'C'], { K: 1 });
  const mixed = MO.fit(studies(BASE.concat([['M', 'B', 'A', 0.20, 0.12], ['M', 'A', 'C', -0.50, 0.13]])), ['A', 'B', 'C'], { K: 1 });
  for (const f of [second, mixed]) {
    assert.equal(f.ok, true, f.error);
    for (const t of ['B', 'C']) { close(f.effects[0][t].estimate, hub.effects[0][t].estimate, 1e-12, t); close(f.effects[0][t].se, hub.effects[0][t].se, 1e-12, t + ' se'); }
  }
  const chain = MO.fit(studies(BASE.concat([['M', 'A', 'B', -0.20, 0.12], ['M', 'B', 'C', -0.30, 0.13]])), ['A', 'B', 'C'], { K: 1 });
  const chainHub = MO.fit(studies(BASE.concat([['M', 'B', 'A', 0.20, 0.12], ['M', 'B', 'C', -0.30, 0.13]])), ['A', 'B', 'C'], { K: 1 });
  assert.equal(chain.ok, true, chain.error);
  close(chain.effects[0].B.estimate, chainHub.effects[0].B.estimate, 1e-12, 'chain = B-hub');
  close(chain.effects[0].B.estimate, -0.3533, 1e-4, 'chain B = correct GLS'); close(chain.effects[0].B.se, 0.1048, 1e-4, 'chain B se');
  const none = MO.fit(studies(BASE.concat(D8, [['M', 'A', 'B', -0.20, 0.12], ['M', 'B', 'C', -0.30, 0.13], ['M', 'C', 'D', 0.1, 0.13]])), ['A', 'B', 'C', 'D'], { K: 1 });
  assert.equal(none.ok, false);
  assert.match(none.error, /The rows of study M do not share one arm/);
});

test('multi-outcome-nma: a 3-arm study given as all three pairs is refused (rows >= arms)', () => {
  const f = MO.fit(studies(BASE.concat([['M', 'A', 'B', -0.20, 0.12], ['M', 'A', 'C', -0.50, 0.13], ['M', 'B', 'C', -0.30, 0.13]])), ['A', 'B', 'C'], { K: 1 });
  assert.equal(f.ok, false);
  assert.match(f.error, /Study M has 3 rows for 3 arms/);
  const dup = MO.fit(studies(BASE.concat([['M', 'A', 'B', -0.20, 0.12], ['M', 'A', 'B', -0.25, 0.12]])), ['A', 'B', 'C'], { K: 1 });
  assert.equal(dup.ok, false);
  assert.match(dup.error, /Study M gives outcome 1 for A vs B more than once/);   // same contrast twice (round 2: merged first, overlap refused)
});

test('multi-outcome-nma: the shared-first-arm entry and 2-arm networks still fit', () => {
  const f = MO.fit(studies(BASE.concat([['M', 'A', 'B', -0.20, 0.12], ['M', 'A', 'C', -0.50, 0.13]])), ['A', 'B', 'C'], { K: 1 });
  assert.equal(f.ok, true);
  const b = MO.fit(studies(BASE), ['A', 'B', 'C'], { K: 1 });
  close(b.taus[0], 0.2305517, 1e-6, 'tau = netmeta DL');
  close(b.effects[0].B.estimate, -0.3941601, 1e-6, 'B');
  close(b.effects[0].B.se, 0.1278882, 1e-6, 'B se');
});

test('multi-outcome-nma page: shows the refusal and says how to enter a multi-arm study', () => {
  const p = loadPage('multi-outcome-nma/index.html', { shared: ['shared/multi-outcome-nma.js'], pick: s => s.includes('AlmMultiOutcomeNMA.fit') });
  assert.match(p.html, /k−1 rows with the same study name, every row containing the same shared arm/);
  p.el('src').value = 'study, trtA, trtB, y1, se1\n' + BASE.concat(D8).map(r => r.join(', ')).join('\n') + '\nM, A, B, -0.20, 0.12\nM, B, C, -0.30, 0.13\nM, C, D, 0.10, 0.13';
  p.el('f-ref').value = 'A';
  p.fire('btn-run');
  const meta = text(p.el('meta').innerHTML);
  assert.match(meta, /Nothing was calculated\. The rows of study M do not share one arm/);
  assert.equal(text(p.ctx.document.querySelector('#effects tbody').innerHTML), '');
});

// Names come from pasted text; the page writes its messages and tables with innerHTML.
test('multi-outcome-nma page: a study name with markup or & in a refusal is shown as text, not HTML', () => {
  const p = loadPage('multi-outcome-nma/index.html', { shared: ['shared/multi-outcome-nma.js'], pick: s => s.includes('AlmMultiOutcomeNMA.fit') });
  const rest = BASE.concat(D8).map(r => r.join(', ')).join('\n');
  for (const name of ['<img src=x onerror=alert(1)>', 'A & B <2020>']) {
    for (const extra of [
      [[name, 'A', 'B', -0.20, 0.12], [name, 'B', 'C', -0.30, 0.13], [name, 'C', 'D', 0.10, 0.13]],     // no common arm
      [[name, 'A', 'B', -0.20, 0.12], [name, 'A', 'B', -0.25, 0.12]]]) {                                // rows >= arms
      p.el('src').value = rest + '\n' + extra.map(r => r.join(', ')).join('\n');
      p.el('f-ref').value = 'A';
      p.fire('btn-run');
      const raw = p.el('meta').innerHTML;
      assert.match(text(raw), /Nothing was calculated\./);
      assert.ok(text(raw).includes(name), 'the name is still shown: ' + raw);
      assert.ok(!raw.includes(name), 'raw name in innerHTML: ' + raw);
      assert.ok(raw.includes(name.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')), raw);
      assert.doesNotMatch(raw, /<img/i);
    }
  }
});

test('multi-outcome-nma page: a treatment name with markup is shown as text in the refusal and in the results', () => {
  const p = loadPage('multi-outcome-nma/index.html', { shared: ['shared/multi-outcome-nma.js'], pick: s => s.includes('AlmMultiOutcomeNMA.fit') });
  const T = '<b id=inj>B</b>', E = '&lt;b id=inj&gt;B&lt;/b&gt;';
  const rows = BASE.map(r => r.map(v => v === 'B' ? T : v));
  p.el('src').value = rows.concat(D8).map(r => r.join(', ')).join('\n') + '\nM, ' + T + ', A, -0.20, 0.12\nM, A, C, -0.30, 0.13\nM, C, D, 0.10, 0.13';
  p.el('f-ref').value = T;
  p.fire('btn-run');
  const refusal = p.el('meta').innerHTML;
  assert.match(text(refusal), /do not share one arm/);
  assert.ok(refusal.includes(E) && !refusal.includes(T), refusal);
  p.el('src').value = rows.map(r => r.join(', ')).join('\n');
  p.fire('btn-run');
  const meta = p.el('meta').innerHTML, eff = p.ctx.document.querySelector('#effects tbody').innerHTML;
  assert.match(text(meta), /K = 1 outcomes, m = 7 studies/);
  assert.ok(meta.includes('Ref = <code>' + E + '</code>') && !meta.includes(T), meta);
  assert.ok(eff.includes('A vs ' + E) && !eff.includes(T), eff);
});

// ---------------------------------------------------------------- nmi
const st = (s, t1, t2, xa, ea, sa, xb, eb, sb) => ({ study: s, t1, t2, X: [[xa], [xb]], TE: [ea, eb], se: [sa, sb] });
const DEGEN = [st('T1', 'A', 'B', 0, 0.30, 0.44, 1, 1.30, 0.22), st('T2', 'A', 'B', 1, 0.42, 0.46, 1, 1.24, 0.24),
  st('T3', 'A', 'C', 0, 0.55, 0.22, 1, 2.05, 0.44), st('T4', 'A', 'C', 0, 0.48, 0.24, 1, 2.12, 0.46)];

test('nmi: both subgroups at the same EM level are pooled by inverse variance (R rma FE + netmeta)', () => {
  const f = NMI.fit(DEGEN, [0.5], { ref: 'A', model: 'fe', points: 'subgroups' });
  assert.equal(f.ok, true);
  const t2 = f.interpolated[1];
  assert.equal(t2.degenerate, true);
  assert.equal(t2.pooled, true);
  close(t2.est, 1.06454680535, 1e-9, 'T2 est');
  close(t2.se, 0.212780363080, 1e-9, 'T2 se');
  const c = (a, b) => f.contrasts.find(x => x.from === a && x.to === b);
  close(c('A', 'B').est, 0.951311828440, 1e-9, 'A->B'); close(c('A', 'B').se, 0.160922482830, 1e-9, 'A->B se');
  close(c('B', 'C').est, 0.348688171560, 1e-9, 'B->C'); close(c('B', 'C').se, 0.240323930656, 1e-9, 'B->C se');
});

test('nmi: an overall-first design (reference convention) still passes row 0 through', () => {
  const r = NMI.interpolateStudy({ X: [[0.5], [0.5], [0.5]], TE: [1.0, 1.3, 0.7], se: [0.2, 0.9, 0.9] }, [0.5]);
  assert.equal(r.degenerate, true);
  assert.equal(r.TE, 1.0);
  assert.equal(r.se, 0.2);
});

test('nmi page: asks for subgroup pooling and labels it (driven in the browser spec)', () => {
  const p = loadPage('nmi/index.html', { shared: ['shared/ma-core.js', 'shared/nma-multiarm-v1.js', 'shared/nmi.js'], pick: s => s.includes('AlmNMI.fit') });
  assert.ok(p.html.includes('points: "subgroups"'));
  assert.match(p.html, /same EM level: both subgroups pooled/);
  assert.match(p.html, /two subgroups have the same EM level gives no slope: its two subgroup effects are pooled by inverse variance/);
});

// ---------------------------------------------------------------- cross-design
const CDROWS = [[-0.35, 0.020, 'rct'], [-0.28, 0.025, 'rct'], [-0.41, 0.018, 'rct'], [-0.32, 0.030, 'rct'], [-0.38, 0.022, 'rct'],
  [-0.95, 0.014, 'obs'], [-1.00, 0.010, 'obs'], [-0.88, 0.012, 'obs'], [-0.92, 0.011, 'obs']].map(([yi, vi, design], i) => ({ label: 's' + i, yi, vi, design }));

test('cross-design: power-prior tau^2 uses alpha-scaled weights (R GENQ)', () => {
  const R = { 1e-6: [0, -0.353999101463, 0.066764097615], 0.01: [0, -0.362885811023, 0.066255662754],
    0.5: [0.079791815475, -0.531524392189, 0.119034865182], 1: [0.079889191890, -0.627549700116, 0.104067345239] };
  for (const [a, [tau2, mu, se]] of Object.entries(R)) {
    const p = CD.fit_powerPrior(CDROWS, Number(a));
    close(p.tau2, tau2, 1e-9, 'tau2 alpha=' + a);
    close(p.mu, mu, 1e-9, 'mu alpha=' + a);
    close(p.sePost, se, 1e-9, 'se alpha=' + a);
    assert.equal(p.warning, undefined);
  }
});

test('cross-design: continuous at alpha = 0 and equal to the naive DL pool at alpha = 1', () => {
  // RCTs with heterogeneity of their own (tau2 = 23/200 alone), obs far away.
  const rows = [{ yi: -0.2, vi: 0.01, design: 'rct' }, { yi: 0.5, vi: 0.25, design: 'rct' },
    { yi: -4, vi: 0.01, design: 'obs' }, { yi: 6, vi: 0.02, design: 'obs' }];
  for (const data of [rows, CDROWS]) {
    const p0 = CD.fit_powerPrior(data, 0), pe = CD.fit_powerPrior(data, 1e-9);
    for (const k of ['tau2', 'mu', 'sePost']) close(pe[k], p0[k], 1e-6, k + ' near alpha 0');
    const p1 = CD.fit_powerPrior(data, 1), n = CD.fitAll(data, { alpha: 1 }).naive;
    for (const k of ['tau2', 'mu', 'sePost']) close(p1[k], n[k], 1e-12, k + ' at alpha 1');
  }
  close(CD.fit_powerPrior(rows, 0).tau2, 23 / 200, 1e-12, 'RCT-only tau2');
});

test('cross-design: with one RCT the power prior says tau^2 comes from the observational studies', () => {
  const rows = [{ yi: -0.2, vi: 0.01, design: 'rct' }, { yi: -4, vi: 0.01, design: 'obs' }, { yi: 6, vi: 0.02, design: 'obs' }];
  assert.match(CD.fit_powerPrior(rows, 0.3).warning, /Fewer than two RCTs/);
  assert.equal(CD.fit_powerPrior(rows, 0).warning, undefined);
  assert.equal(CD.fit_powerPrior(rows, 1).warning, undefined);
});

// ---------------------------------------------------------------- PR 904 review (network input refusals, round 2)
// 1. The bus import wrote "Drug, low" as "Drug low", merging two treatments: a tree became a triangle (dQ 21.33, p 3.9e-6).
// 2. A first line whose number fields were any alphabetic text was skipped as a header ("A, B, unavailable, unavailable").
// 3. "1e309" read as Infinity passed the checks and the engine dropped that estimate.
// 4. A design label "constructor", "toString" or "__proto__" hit Object.prototype and was refused as multi-arm.
const NGI = () => loadPage('nma-global-inconsistency/index.html', { shared: ['shared/ma-comparisons-v1.js'], pick: s => s.includes('function strictNum') || s.includes('MaComparisons.toContrasts') });
const ngiRun = (p, src) => { p.el('src').value = src; p.fire('btn-run'); return { r: p.ctx._almLastNgi(), msg: text(p.el('lr-result').innerHTML) }; };
const TRI = 'A, B, 0.1, 0.1\nA, C, 0.8, 0.1\nB, C, 0.45, 0.1';

test('nma-global-inconsistency: bus names with commas, quotes or a leading # keep their identity', () => {
  const p = NGI();
  const M = p.ctx.MaComparisons;
  const arm = (treatment, mean) => ({ treatment, mean, sd: 1, n: 200 });
  const env = { effectMeasure: 'MD', studies: [{ id: 'S1', arms: [arm('Placebo', 0.1), arm('Drug, low', 0)] },
    { id: 'S2', arms: [arm('Drug low', 0.1), arm('C', 0)] }, { id: 'S3', arms: [arm('Placebo', 1), arm('C', 0)] }] };
  const out = ngiRun(p, p.ctx.__almNgiBusText(M.toContrasts(env)));
  assert.equal(out.r && out.r.trts.length, 4, JSON.stringify(out));          // a tree of four treatments, not a triangle of three
  assert.equal(out.r.dDf, 0);
  assert.match(out.msg, /not testable/);
  const odd = { effectMeasure: 'MD', studies: [{ id: 'S1', arms: [arm('#1 "best"', 0.1), arm(' B', 0)] },
    { id: 'S2', arms: [arm('#1 "best"', 0.3), arm('C', 0)] }, { id: 'S3', arms: [arm(' B', 1), arm('C', 0)] }] };
  const o2 = ngiRun(p, p.ctx.__almNgiBusText(M.toContrasts(odd)));
  assert.deepEqual([...o2.r.trts].sort(), [' B', '#1 "best"', 'C'].sort());
  assert.equal(o2.r.dDf, 1);
  const nl = { effectMeasure: 'MD', studies: [{ id: 'S1', arms: [arm('Drug\nlow', 0.1), arm('B', 0)] }, { id: 'S2', arms: [arm('B', 0.1), arm('C', 0)] }] };
  assert.throws(() => p.ctx.__almNgiBusText(M.toContrasts(nl)), /line break/);
});

test('nma-global-inconsistency: quoted fields are read as one name; a broken quote is refused by line', () => {
  const p = NGI();
  const a = ngiRun(p, '"Drug, low", B, 0.1, 0.1\n"Drug, low", C, 0.8, 0.1\nB, C, 0.45, 0.1').r;
  assert.deepEqual([...a.trts].sort(), ['B', 'C', 'Drug, low']);
  const b = ngiRun(p, '"Drug, low, B, 0.1, 0.1\n' + TRI);
  assert.equal(b.r, null);
  assert.match(b.msg, /Line 1/);
});

// Owner's rule: where main accepted an input, keep main's reading and warn. A first line whose number fields are words
// is still skipped as a header (as main did), but never silently: a warning names the line and its text. Documented
// headers are skipped quietly; spelled-out missing markers in a first line are refused (branch rule, 482ed948).
// Quantile-ma now refuses unrecognized word rows to uphold its strict input contract (PR 986).
const WARN = /Line 1 was read as a column header and skipped: .*If it is data, its numbers are unreadable/;
test('network pages: a first line of words is skipped with a visible warning; documented headers quietly; missing markers refused', () => {
  const p = NGI();
  for (const h of ['A, B, unavailable, unavailable', 'A, B, mortality, mortality_se']) {
    const w = ngiRun(p, h + '\n' + TRI);
    assert.ok(w.r, h + ': ' + w.msg); assert.equal(w.r.dDf, 1);
    assert.match(w.msg, WARN, h); assert.ok(w.msg.includes(h), w.msg);
  }
  for (const h of ['treat1, treat2, logOR, seTE', 't1, t2, te, se, design', 'treatment 1, treatment 2, effect, SE']) {
    const ok = ngiRun(p, h + '\n' + TRI);
    assert.ok(ok.r, h + ': ' + ok.msg); assert.equal(ok.r.dDf, 1); assert.doesNotMatch(ok.msg, /column header/, h);
  }
  const nr = ngiRun(p, 'A, B, Not reported, Not reported\n' + TRI);
  assert.equal(nr.r, null); assert.match(nr.msg, /Line 1/);
  const xss = ngiRun(p, 'A, B, <b>x</b>, y_se\n' + TRI);
  assert.ok(!/<b>x<\/b>/.test(p.el('lr-result').innerHTML), 'the skipped line is escaped');

  for (const [page, engine, fn, warnEl] of [['cross-design', 'shared/cross-design.js', '__almLastCrossDesign', '#results tbody'], ['cross-network', 'shared/cross-network-synthesis.js', '__almLastCrossNetwork', 'warnings']]) {
    const q = loadPage(page + '/index.html', { shared: [engine], pick: s => s.includes('function strictNum') });
    const where = () => text(warnEl[0] === '#' ? q.ctx.document.querySelector(warnEl).innerHTML : q.el(warnEl).innerHTML);
    const data = 'A, -0.1, 0.01, rct\nA, -0.2, 0.02, rct\nA, -0.3, 0.02, obs';
    q.el('src').value = 'A, unavailable, unavailable, rct\n' + data; q.fire('btn-run');
    assert.ok(q.ctx[fn](), page + ' skipped as main did'); assert.match(where(), WARN, page); assert.ok(where().includes('A, unavailable, unavailable, rct'), page);
    q.el('src').value = (page === 'cross-design' ? 'label, yi, vi, design\n' : 'contrast, yi, vi, design\n') + data; q.fire('btn-run');
    assert.ok(q.ctx[fn](), page + ' documented header'); assert.doesNotMatch(where(), /column header/, page);
    q.el('src').value = 'A, Not reported, Not reported, rct\n' + data; q.fire('btn-run');
    assert.equal(q.ctx[fn](), null, page); assert.match(text(q.ctx.document.querySelector('#results tbody').innerHTML), /Line 1/, page);
  }
  const mo = loadPage('multi-outcome-nma/index.html', { shared: ['shared/multi-outcome-nma.js'], pick: s => s.includes('AlmMultiOutcomeNMA.fit') });
  const moData = BASE.map(r => r.join(', ')).join('\n');
  mo.el('f-ref').value = 'A';
  for (const h of ['study, trtA, trtB, mortality, mortality_se', 'S0, A, B, unavailable, unavailable']) {
    mo.el('src').value = h + '\n' + moData; mo.fire('btn-run');
    const m = text(mo.el('meta').innerHTML);
    assert.match(m, /m = 7 studies/, h); assert.match(m, WARN, h); assert.ok(m.includes(h), m);
  }
  for (const h of ['studyId, trtA, trtB, y_o1, se_o1', 'study, trtA, trtB, y1, se1']) {
    mo.el('src').value = h + '\n' + moData; mo.fire('btn-run');
    const m = text(mo.el('meta').innerHTML);
    assert.match(m, /m = 7 studies/, h); assert.doesNotMatch(m, /column header/, h);
  }
  mo.el('src').value = 'S0, A, B, Not reported, ND\n' + moData; mo.fire('btn-run');
  assert.match(text(mo.el('meta').innerHTML), /Line 1/);
  const qm = loadPage('quantile-ma/index.html', { shared: ['shared/ma-core.js', 'shared/quantile-ma-v1.js'], pick: s => s.includes('AlmQuantileMA.analyze') });
  const qData = 'S1, -1, 0.5, -3, 0.5\nS2, -3, 0.6, -2, 0.4\nS3, 0.5, 0.7, -4, 0.6';
  qm.el('f-quantiles').value = '0.25, 0.75';
  qm.el('f-data').value = 'S0, unavailable, unavailable, unavailable, unavailable\n' + qData; qm.fire('btn-run');
  assert.equal(qm.ctx.__lastQMA, null, 'quantile-ma refuses an unreadable first study');
  assert.match(text(qm.el('result').innerHTML), /Line 1 \("S0"\), quantile 1: "unavailable"/);
  qm.el('f-data').value = 'label, est, SE, est, SE\n' + qData; qm.fire('btn-run');
  assert.ok(qm.ctx.__lastQMA, 'quantile-ma documented header'); assert.doesNotMatch(text(qm.el('result').innerHTML), /column header/);
  qm.el('f-data').value = 'S0, Not reported, NR, unknown, N.R.\n' + qData; qm.fire('btn-run');
  assert.equal(qm.ctx.__lastQMA, null); assert.match(text(qm.el('result').innerHTML), /Line 1/);
});

// cross-network wrote contrast names (pasted text) into innerHTML unescaped, in the table and in the engine's warnings.
test('cross-network page: a contrast name with markup is shown as text in the table and the warnings', () => {
  const q = loadPage('cross-network/index.html', { shared: ['shared/cross-network-synthesis.js'], pick: s => s.includes('function strictNum') });
  const N = '<img src=x onerror=alert(1)>', E = '&lt;img src=x onerror=alert(1)&gt;';
  q.el('src').value = `${N}, -0.55, 0.014, obs\n${N}, -0.50, 0.012, obs\nA & B, -0.3, 0.02, rct\nA & B, -0.2, 0.03, rct`;
  q.fire('btn-run');
  const tb = q.ctx.document.querySelector('#results tbody').innerHTML, wr = q.el('warnings').innerHTML;
  assert.ok(q.ctx.__almLastCrossNetwork());
  for (const h of [tb, wr]) { assert.doesNotMatch(h, /<img/i, h); }
  assert.ok(tb.includes(E) && tb.includes('A &amp; B'), tb);
  assert.ok(wr.includes(E), wr);
});

test('network pages: a number too large to be finite (1e309) is refused, never read as Infinity', () => {
  const qm = loadPage('quantile-ma/index.html', { shared: ['shared/ma-core.js', 'shared/quantile-ma-v1.js'], pick: s => s.includes('AlmQuantileMA.analyze') });
  qm.el('f-quantiles').value = '0.25, 0.75';
  for (const d of ['S1, -1, 0.2, -2, 0.2\nS2, 1e309, 0.2, -3, 0.2\nS3, -2, 0.2, -4, 0.2', 'S1, -1, 0.2, -2, 0.2\nS2, -1, 1e309, -3, 0.2\nS3, -2, 0.2, -4, 0.2']) {
    qm.el('f-data').value = d; qm.fire('btn-run');
    assert.equal(qm.ctx.__lastQMA, null, d); assert.match(text(qm.el('result').innerHTML), /Line 2/);
  }
  const p = NGI();
  const n = ngiRun(p, 'A, B, 0.1, 0.1\nA, C, 1e309, 0.1\nB, C, 0.45, 0.1');
  assert.equal(n.r, null); assert.match(n.msg, /Line 2/);
  for (const page of ['nma-global-inconsistency', 'cross-design', 'cross-network', 'multi-outcome-nma']) {
    const src = readFileSync(new URL('../../../../' + page + '/index.html', import.meta.url), 'utf8');
    const def = src.match(/function strictNum\(s\) \{[^\n]*\}/)[0];
    const strictNum = new Function(def + '; return strictNum;')();
    assert.ok(Number.isNaN(strictNum('1e309')) && Number.isNaN(strictNum('-1e400')), page);
    assert.equal(strictNum('1e308'), 1e308, page);
  }
});

test('nma-global-inconsistency: design labels and treatments named like Object.prototype members are ordinary names', () => {
  const p = NGI();
  for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    const d = ngiRun(p, `A, B, 0.1, 0.1, ${name}\nA, C, 0.8, 0.1, AC\nB, C, 0.45, 0.1, BC`);
    assert.ok(d.r, name + ': ' + d.msg); assert.equal(d.r.dDf, 1, name);
    const t = ngiRun(p, `${name}, B, 0.1, 0.1\n${name}, C, 0.8, 0.1\nB, C, 0.45, 0.1`);
    assert.ok(t.r, name + ' as treatment: ' + t.msg); assert.equal(t.r.dDf, 1, name);
    assert.ok(t.r.trts.includes(name), name);
  }
});

test('multi-outcome-nma: a treatment named __proto__ gets its own effect row', () => {
  const rows = BASE.map(r => r.map(v => v === 'B' ? '__proto__' : v));
  const f = MO.fit(studies(rows), ['A', '__proto__', 'C'], { K: 1 });
  assert.equal(f.ok, true);
  assert.ok(Object.prototype.hasOwnProperty.call(f.effects[0], '__proto__'));
  close(f.effects[0]['__proto__'].estimate, -0.3941601, 1e-6, '__proto__ = B');
});

// ---------------------------------------------------------------- PR 904 review round 2
// nmi: "no EM variation -> pool the subgroups" also fired when the design was only rank-deficient (correlated
// modifiers). Pool only identical design rows; a target that is an observed row uses that row; an estimable target
// (in the row space of [1|X]) is computed on a full-rank column subset; anything else is refused, naming the study.
// R 4.6.0 (MASS::ginv sandwich and lm(y ~ x1 + x2) with x2 aliased agree):
//   X = (0,0),(1,1),(.5,.5),(1,1), TE = 0, 2, .7, 1.6, se = .1, .2, .3, .25, target (.25,.25):
//   est 0.386363636364, se 0.113203721867; review case X = (0,0),(1,1), TE 0, 2, target (0,0): est 0, se 0.1.
test('nmi: a rank-deficient design is not pooled: observed target row, estimable target (R), refusal otherwise', () => {
  const sub = { points: 'subgroups' };
  const a = NMI.interpolateStudy({ X: [[0, 0], [1, 1]], TE: [0, 2], se: [0.1, 0.1] }, [0, 0], sub);
  close(a.TE, 0, 1e-12, 'observed row TE'); close(a.se, 0.1, 1e-12, 'observed row se');
  assert.equal(a.pooled, false);
  const b = NMI.interpolateStudy({ X: [[0, 0], [1, 1], [0.5, 0.5], [1, 1]], TE: [0, 2, 0.7, 1.6], se: [0.1, 0.2, 0.3, 0.25] }, [0.25, 0.25], sub);
  close(b.TE, 0.386363636364, 1e-9, 'estimable TE'); close(b.se, 0.113203721867, 1e-9, 'estimable se');
  const c = NMI.interpolateStudy({ X: [[0, 0], [1, 1]], TE: [0, 2], se: [0.1, 0.1] }, [1, 0], sub);
  assert.ok(c.error, JSON.stringify(c));
  const st = (s, t1, t2, X, TE, se) => ({ study: s, t1, t2, X, TE, se });
  const f = NMI.fit([st('Odd', 'A', 'B', [[0, 0], [1, 1]], [0, 2], [0.1, 0.1]), st('T2', 'A', 'C', [[0, 0], [1, 0], [0, 1]], [0.1, 0.5, 0.4], [0.1, 0.1, 0.1])], [1, 0], { ref: 'A', model: 'fe', points: 'subgroups' });
  assert.equal(f.ok, false); assert.match(f.error, /study Odd/i);
  const same = NMI.interpolateStudy({ X: [[1, 0], [1, 0]], TE: [0.3, 0.5], se: [0.1, 0.1] }, [0.5, 0.5], sub);
  assert.equal(same.pooled, true); close(same.TE, 0.4, 1e-12, 'identical rows pooled');
  // Round 12: the target lies off the only observed level, so the pool assumes no effect modification there: a warning
  // on the result, in both points modes (overall-first keeps row 0, the overall estimate, as main did). Main used
  // subgroup 1 alone (0.3, SE 0.1) at any target.
  assert.match(same.warning || '', /outside the only effect-modifier level observed/);
  assert.match(same.warning, /assumes no effect modification/);
  const sameFirst = NMI.interpolateStudy({ X: [[1, 0], [1, 0]], TE: [0.3, 0.5], se: [0.1, 0.1] }, [0.5, 0.5], {});
  close(sameFirst.TE, 0.3, 1e-12, 'overall-first off level'); assert.match(sameFirst.warning || '', /assumes no effect modification/);
  // At the observed level: the same pool, no warning, in both modes.
  const at = NMI.interpolateStudy({ X: [[1, 0], [1, 0]], TE: [0.3, 0.5], se: [0.1, 0.1] }, [1, 0], sub);
  assert.equal(at.pooled, true); close(at.TE, 0.4, 1e-12, 'at-level pooled'); assert.equal(at.warning, undefined);
  assert.equal(NMI.interpolateStudy({ X: [[1, 0], [1, 0]], TE: [0.3, 0.5], se: [0.1, 0.1] }, [1, 0], {}).warning, undefined);
  // fit(): the warning names the study and reaches the network's warning list (Codex's network).
  const f2 = NMI.fit([st('S1', 'A', 'B', [[0], [0]], [0, 0], [0.1, 0.1]), st('S2', 'A', 'C', [[0], [1]], [0, 10], [0.1, 0.1])], [1], { ref: 'A', model: 'fe', points: 'subgroups' });
  assert.equal(f2.ok, true); close(f2.interpolated[0].se, Math.sqrt(0.005), 1e-12, 'S1 pooled se');
  assert.match(f2.interpolated[0].warning || '', /assumes no effect modification/);
  assert.ok((f2.warnings || []).some(w => /^Study S1: .*outside the only effect-modifier level observed/.test(w)), JSON.stringify(f2.warnings));
  assert.ok(!(f2.warnings || []).some(w => /^Study S2/.test(w)));
  const f3 = NMI.fit([st('S1', 'A', 'B', [[0], [0]], [0, 0], [0.1, 0.1]), st('S2', 'A', 'C', [[0], [1]], [0, 10], [0.1, 0.1])], [0], { ref: 'A', model: 'fe', points: 'subgroups' });
  assert.ok(!(f3.warnings || []).some(w => /outside the only/.test(w)), 'no warning at the observed level');
});

// multi-outcome-nma: complementary outcome rows of one contrast (main read them) are merged before the arm-count check.
test('multi-outcome-nma: complementary outcome rows for one contrast are merged; an outcome given twice is refused', () => {
  const other = [['S2', 'A', 'B', -0.1, 0.12, -0.2, 0.15], ['S3', 'A', 'C', 0.3, 0.1, 0.1, 0.2], ['S4', 'B', 'C', 0.2, 0.15, 0.25, 0.2]];
  const mk = rows => { const by = {}, order = []; for (const r of rows) { if (!by[r[0]]) { by[r[0]] = []; order.push(r[0]); } by[r[0]].push({ trtA: r[1], trtB: r[2], outcomes: [{ yi: r[3], sei: r[4] }, { yi: r[5], sei: r[6] }] }); } return order.map(id => ({ id, contrasts: by[id] })); };
  const one = MO.fit(mk([['S1', 'A', 'B', 0.2, 0.1, 0.4, 0.2]].concat(other)), ['A', 'B', 'C'], { K: 2 });
  assert.equal(one.ok, true);
  for (const split of [[['S1', 'A', 'B', 0.2, 0.1, NaN, NaN], ['S1', 'A', 'B', NaN, NaN, 0.4, 0.2]],
    [['S1', 'A', 'B', 0.2, 0.1, NaN, NaN], ['S1', 'B', 'A', NaN, NaN, -0.4, 0.2]]]) {
    const two = MO.fit(mk(split.concat(other)), ['A', 'B', 'C'], { K: 2 });
    assert.equal(two.ok, true, two.error);
    for (const k of [0, 1]) for (const t of ['B', 'C']) {
      close(two.effects[k][t].estimate, one.effects[k][t].estimate, 1e-12, 'est ' + k + t);
      close(two.effects[k][t].se, one.effects[k][t].se, 1e-12, 'se ' + k + t);
    }
  }
  const dup = MO.fit(mk([['S1', 'A', 'B', 0.2, 0.1, NaN, NaN], ['S1', 'A', 'B', 0.3, 0.1, NaN, NaN]].concat(other)), ['A', 'B', 'C'], { K: 2 });
  assert.equal(dup.ok, false); assert.match(dup.error, /Study S1 gives outcome 1 for A vs B more than once/);
  const p = loadPage('multi-outcome-nma/index.html', { shared: ['shared/multi-outcome-nma.js'], pick: s => s.includes('AlmMultiOutcomeNMA.fit') });
  p.el('f-ref').value = 'A';
  p.el('src').value = 'S1, A, B, 0.2, 0.1, NA, NA\nS1, A, B, NA, NA, 0.4, 0.2'; p.fire('btn-run');
  const eff = text(p.ctx.document.querySelector('#effects tbody').innerHTML);
  assert.match(eff, /B vs A Outcome 1 0\.2000 0\.1000/, eff); assert.match(eff, /B vs A Outcome 2 0\.4000 0\.2000/, eff);
});

// ---------------------------------------------------------------- PR 904 review round 3
// nmi: an observed target took that subgroup alone and dropped the others (10, SE 0.1); the estimable regression is
// R lm(y ~ x1 + x2) with x2 aliased: 4, SE 0.057735026919 (MASS::ginv sandwich), continuous at (.499999, .499999).
test('nmi: a rank-deficient design is fitted by regression even at an observed target (R lm)', () => {
  const d = { X: [[0, 0], [0.5, 0.5], [1, 1]], TE: [0, 10, 2], se: [0.1, 0.1, 0.1] }, sub = { points: 'subgroups' };
  const a = NMI.interpolateStudy(d, [0.5, 0.5], sub), b = NMI.interpolateStudy(d, [0.499999, 0.499999], sub);
  close(a.TE, 4, 1e-9, 'observed target'); close(a.se, 0.057735026919, 1e-9, 'observed target se');
  close(b.TE, 3.999998, 1e-9, 'near target'); close(b.se, 0.057735026919, 1e-9, 'near target se');
});

// nma-global-inconsistency: main had no comment lines; it read "#A, B, 0.1, 0.1" as a row for treatment "#A"
// (dQ 78.84375, df 2). A # line that is a complete row is read as data, with a warning; any other # line is a note.
test('nma-global-inconsistency: a # line that is a complete row is read as data (as main did) and warned about', () => {
  const p = NGI();
  const o = ngiRun(p, '#A, B, 0.1, 0.1\n#A, C, 2, 0.1\nB, C, 0.45, 0.1\nB, D, 0.5, 0.1\nC, D, 0.05, 0.1');
  assert.ok(o.r, o.msg);
  assert.deepEqual([...o.r.trts].sort(), ['#A', 'B', 'C', 'D']);
  close(o.r.dQ, 78.84375, 1e-9, 'dQ'); assert.equal(o.r.dDf, 2);
  assert.match(o.msg, /Line 1 starts with # but is a complete row, so it was read as data/);
  assert.match(o.msg, /Line 2 starts with #/);
  const note = ngiRun(p, '# t1, t2, logOR, se (my notes)\n' + TRI);
  assert.ok(note.r); assert.equal(note.r.dDf, 1); assert.doesNotMatch(note.msg, /starts with #/);
});

// The other four pages skipped # lines as comments on main (startsWith("#") / ln[0] === "#") and still do (checked here for two).
test('cross-design, cross-network: # lines are comments, as on main', () => {
  for (const [page, engine, fn] of [['cross-design', 'shared/cross-design.js', '__almLastCrossDesign'], ['cross-network', 'shared/cross-network-synthesis.js', '__almLastCrossNetwork']]) {
    const q = loadPage(page + '/index.html', { shared: [engine], pick: s => s.includes('function strictNum') });
    q.el('src').value = '#A, -0.9, 0.01, rct\nA, -0.1, 0.01, rct\nA, -0.2, 0.02, rct\nA, -0.3, 0.02, obs'; q.fire('btn-run');
    const r = q.ctx[fn]();
    assert.ok(r, page);
    if (page === 'cross-design') assert.equal(r.rows.length, 3); else assert.equal(r.contrasts.A.k_rct, 2);
  }
});

// cross-design: the engine's "fewer than two RCTs" note on the power prior was computed but never shown.
test('cross-design page: the power prior shows its fewer-than-two-RCTs warning', () => {
  const q = loadPage('cross-design/index.html', { shared: ['shared/cross-design.js'], pick: s => s.includes('function strictNum') });
  q.el('f-alpha').value = '0.5';
  q.el('src').value = 'R1, -0.2, 0.01, rct\nO1, -4, 0.01, obs\nO2, 6, 0.02, obs'; q.fire('btn-run');
  assert.match(text(q.ctx.document.querySelector('#results tbody').innerHTML), /Fewer than two RCTs: τ² comes from the observational studies/);
  q.el('src').value = CDROWS.map(r => [r.label, r.yi, r.vi, r.design].join(', ')).join('\n'); q.fire('btn-run');
  assert.doesNotMatch(text(q.ctx.document.querySelector('#results tbody').innerHTML), /Fewer than two RCTs/);
});

// ---------------------------------------------------------------- PR 904 review round 5
// multi-outcome-nma: merged rows took the first row's direction, and the between-outcome correlation is a centred
// Pearson r of row residuals, so the direction a contrast was typed in (and the row order) changed the fit
// (outcome 2 B vs A 1.52652334 vs 1.52072688). Every contrast is put in one direction before merging.
test('multi-outcome-nma: results do not depend on row order or on typing B, A instead of A, B', () => {
  const ST = (rows) => { const by = {}, order = []; for (const r of rows) { if (!by[r[0]]) { by[r[0]] = []; order.push(r[0]); } by[r[0]].push({ trtA: r[1], trtB: r[2], outcomes: [{ yi: r[3], sei: r[4] }, { yi: r[5], sei: r[6] }] }); } return order.map(id => ({ id, contrasts: by[id] })); };
  const rest = [['S2', 'A', 'B', 0.4, 0.15, 1.1, 0.3], ['S3', 'A', 'C', 0.9, 0.12, 2.6, 0.25], ['S4', 'B', 'C', 0.2, 0.2, 0.3, 0.12], ['S5', 'A', 'C', 1.3, 0.18, 1.9, 0.22]];
  const flip = r => [r[0], r[2], r[1], -r[3], r[4], -r[5], r[6]];
  const doc = MO.fit(ST([['S1', 'A', 'B', 1, 0.1, 2, 0.2]].concat(rest)), ['A', 'B', 'C'], { K: 2 });
  assert.equal(doc.ok, true, doc.error);
  const N = NaN, variants = {
    'split A,B then B,A': [['S1', 'A', 'B', 1, 0.1, N, N], ['S1', 'B', 'A', N, N, -2, 0.2]].concat(rest),
    'split B,A then A,B': [['S1', 'B', 'A', N, N, -2, 0.2], ['S1', 'A', 'B', 1, 0.1, N, N]].concat(rest),
    'whole study flipped': [['S1', 'B', 'A', -1, 0.1, -2, 0.2]].concat(rest.map((r, i) => (i === 1 ? flip(r) : r))),
    'rows reversed': [['S1', 'A', 'B', 1, 0.1, 2, 0.2]].concat(rest).reverse(),
  };
  for (const [name, rows] of Object.entries(variants)) {
    const f = MO.fit(ST(rows), ['A', 'B', 'C'], { K: 2 });
    assert.equal(f.ok, true, name + ': ' + f.error);
    for (const k of [0, 1]) for (const t of ['B', 'C']) {
      close(f.effects[k][t].estimate, doc.effects[k][t].estimate, 1e-10, name + ' est ' + k + t);
      close(f.effects[k][t].se, doc.effects[k][t].se, 1e-10, name + ' se ' + k + t);
    }
    close(f.Sigma_RE_outcomes[0][1], doc.Sigma_RE_outcomes[0][1], 1e-10, name + ' Sigma01');
  }
});

// nma-global-inconsistency: a typed design label "AC" on an A-B row merged with the A-C pair's generated name "AC".
test('nma-global-inconsistency: a typed design label cannot merge with another comparison\'s generated name', () => {
  const p = NGI();
  const o = ngiRun(p, 'A, B, 0.1, 0.1, AC\nA, C, 0.8, 0.1\nB, C, 0.45, 0.1');
  const perTyped = text(p.el('per-body').innerHTML);   // read before the second run replaces the table
  const t = ngiRun(p, TRI);
  assert.ok(o.r, o.msg); assert.equal(o.r.dDf, 1);
  close(o.r.dQ, t.r.dQ, 1e-12, 'same triangle as unlabelled');
  assert.match(perTyped, /AC \(A vs B\)/);   // the typed label stays, told apart from the A vs C comparison
});

// ---------------------------------------------------------------- PR 904 review round 6
// The fit must not depend on any choice that does not change the data: (a) row order, (b) the direction a row or a
// whole study is typed in, (c) the reference treatment, (d) the order of the treatment list. Round 5 turned rows to
// the treatment-list order, which made the fit depend on the reference (ref A: B-A 1.691393714, ref B: -1.692811210).
// Property test on two networks with unequal SEs, a 3-arm study and complementary split rows: every pairwise contrast
// (estimate and SE, from beta and cov), the between-outcome Sigma and the taus agree to 1e-10 over seeded variants.
function moPairs(f) {
  const T = f.treatments, nB = T.length - 1, out = {};
  const idx = t => T.indexOf(t) - 1;   // -1 = reference
  for (let k = 0; k < f.K; k++) for (const t of T) for (const u of T) {
    if (!(t < u)) continue;
    const it = idx(t), iu = idx(u), b = k * nB;
    const dt = it < 0 ? 0 : f.beta[b + it], du = iu < 0 ? 0 : f.beta[b + iu];
    const vt = it < 0 ? 0 : f.cov[b + it][b + it], vu = iu < 0 ? 0 : f.cov[b + iu][b + iu], c = it < 0 || iu < 0 ? 0 : f.cov[b + it][b + iu];
    out[k + '|' + t + '|' + u] = [du - dt, Math.sqrt(vt + vu - 2 * c)];
  }
  return out;
}
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function moStudies(rows) {
  const by = {}, order = [];
  for (const r of rows) { if (!by[r[0]]) { by[r[0]] = []; order.push(r[0]); } by[r[0]].push({ trtA: r[1], trtB: r[2], outcomes: [{ yi: r[3], sei: r[4] }, { yi: r[5], sei: r[6] }] }); }
  return order.map(id => ({ id, contrasts: by[id] }));
}
const N_ = NaN;
const MO_NETS = {
  // tau > 0 on both outcomes (0.336, 0.338) so Sigma_RE^outcomes enters the fit; an earlier version had tau = 0 here.
  'four treatments, 3-arm hub, split rows': [['S1', 'A', 'B', 0.5, 0.10, 1.0, 0.20], ['S2', 'A', 'C', 0.9, 0.15, 1.6, 0.25], ['S3', 'B', 'C', -0.3, 0.20, 0.9, 0.12],
    ['S4', 'C', 'D', 0.8, 0.11, -0.2, 0.30], ['S5', 'A', 'D', 1.4, 0.25, 2.2, 0.18], ['S6', 'B', 'D', 0.1, 0.19, 1.9, 0.14],
    ['S7', 'A', 'B', 1.2, 0.12, 0.4, 0.16], ['S9', 'A', 'C', 0.2, 0.13, 2.4, 0.21],
    ['M', 'A', 'B', 0.6, 0.13, 1.2, 0.22], ['M', 'A', 'C', 1.0, 0.14, 1.8, 0.20], ['P', 'B', 'D', 0.8, 0.16, N_, N_], ['P', 'D', 'B', N_, N_, -1.5, 0.27]],
  // round 8: outcomes missing in single studies (not split rows), so each correlation uses a different subset.
  'missing outcomes': [['U1', 'A', 'B', 0.5, 0.10, N_, N_], ['U2', 'A', 'C', 0.9, 0.15, 1.6, 0.25], ['U3', 'B', 'C', -0.3, 0.20, 0.9, 0.12],
    ['U4', 'C', 'D', N_, N_, -0.2, 0.30], ['U5', 'A', 'D', 1.4, 0.25, 2.2, 0.18], ['U6', 'B', 'D', 0.1, 0.19, 1.9, 0.14],
    ['U7', 'A', 'B', 1.2, 0.12, 0.4, 0.16], ['U8', 'A', 'C', 0.2, 0.13, 2.4, 0.21], ['U9', 'B', 'D', N_, N_, 0.3, 0.2],
    ['U10', 'A', 'D', 0.4, 0.22, N_, N_], ['M2', 'A', 'B', 0.6, 0.13, 1.2, 0.22], ['M2', 'A', 'C', 1.0, 0.14, N_, N_]],
  'chained 3-arm, shared second arm, reversed split': [['T1', 'Yv', 'Xa', 0.4, 0.12, -0.2, 0.18], ['T2', 'Zq', 'Xa', 1.1, 0.21, 0.6, 0.15], ['T3', 'Yv', 'Zq', 0.5, 0.17, 0.9, 0.26],
    ['T4', 'Wb', 'Xa', -0.3, 0.14, 0.2, 0.11], ['T5', 'Wb', 'Zq', 0.9, 0.23, 0.1, 0.19],
    ['C3', 'Xa', 'Yv', -0.5, 0.15, 0.3, 0.2], ['C3', 'Yv', 'Zq', 0.6, 0.18, 0.7, 0.16], ['Q', 'Zq', 'Wb', N_, N_, -0.4, 0.21], ['Q', 'Wb', 'Zq', 0.8, 0.13, N_, N_], ['T6', 'Xa', 'Yv', -0.2, 0.3, 0.4, 0.28]],
};
const flipRow = r => [r[0], r[2], r[1], -r[3], r[4], -r[5], r[6]];
function moVariant(rows, seed) {
  const R = rng(seed), out = rows.map(r => (R() < 0.5 ? flipRow(r) : r.slice()));
  const study = out[Math.floor(R() * out.length)][0];                       // one whole study flipped
  for (let i = 0; i < out.length; i++) if (out[i][0] === study) out[i] = flipRow(out[i]);
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  const T = [...new Set(out.flatMap(r => [r[1], r[2]]))];
  for (let i = T.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [T[i], T[j]] = [T[j], T[i]]; }
  // (e) a bijective renaming of the treatments: a shuffled set of new names, so names that sorted first may sort last.
  const NEW = ['Zz', 'a1', 'Mm', 'b', 'Q', '0x'].slice(0, T.length);
  for (let i = NEW.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [NEW[i], NEW[j]] = [NEW[j], NEW[i]]; }
  const name = Object.fromEntries(T.map((t, i) => [t, NEW[i]]));
  return { rows: out.map(r => [r[0], name[r[1]], name[r[2]], r[3], r[4], r[5], r[6]]), treatments: T.map(t => name[t]), name };
}
test('multi-outcome-nma: invariant to row order, entry direction, reference, treatment-list order and treatment names', () => {
  for (const [name, rows] of Object.entries(MO_NETS)) {
    const T0 = [...new Set(rows.flatMap(r => [r[1], r[2]]))].sort();
    const base = MO.fit(moStudies(rows), T0, { K: 2 });
    assert.equal(base.ok, true, name + ': ' + base.error);
    assert.ok(base.taus[0] > 0.1 && base.taus[1] > 0.1 && Math.abs(base.Sigma_RE_outcomes[0][1]) > 0.01, name + ': heterogeneous, so Sigma matters');
    const P0 = moPairs(base), refs = new Set();
    for (let seed = 1; seed <= 24; seed++) {
      const v = moVariant(rows, seed); refs.add(Object.keys(v.name).find(o => v.name[o] === v.treatments[0]));
      const f = MO.fit(moStudies(v.rows), v.treatments, { K: 2 });
      assert.equal(f.ok, true, name + ' seed ' + seed + ': ' + f.error);
      const P = moPairs(f), back = Object.fromEntries(Object.entries(v.name).map(([o, n2]) => [n2, o]));
      for (const key of Object.keys(P)) {                                     // map renamed pairs back to the originals
        const [k, t, u] = key.split('|'), ot = back[t], ou = back[u];
        const k0 = ot < ou ? k + '|' + ot + '|' + ou : k + '|' + ou + '|' + ot, s = ot < ou ? 1 : -1;
        close(s * P[key][0], P0[k0][0], 1e-10, name + ' seed ' + seed + ' est ' + key);
        close(P[key][1], P0[k0][1], 1e-10, name + ' seed ' + seed + ' se ' + key);
      }
      for (let a = 0; a < 2; a++) { close(f.taus[a], base.taus[a], 1e-10, 'tau'); for (let b = 0; b < 2; b++) close(f.Sigma_RE_outcomes[a][b], base.Sigma_RE_outcomes[a][b], 1e-10, name + ' seed ' + seed + ' Sigma'); }
    }
    assert.equal(refs.size, T0.length, name + ': every treatment served as the reference');
  }
});

// ---------------------------------------------------------------- PR 904 review round 8
// With outcomes missing, each pairwise correlation uses the studies reporting both, so the K x K matrix need not be a
// correlation matrix. Codex's 12-study, 3-outcome repro: smallest eigenvalue -0.0417 (correlation scale); GLS then gave
// outcome 3 a negative variance, clamped to 0, shown as SE 0.0000 with a zero-width CI and ok:true (main: SE 0.178713).
// The matrix is now replaced by the nearest correlation matrix (Higham 2002, as R Matrix::nearPD(corr = TRUE)), with a
// warning; a variance <= 0 or not finite is refused, never clamped. Oracle: R 4.6.0, lanes/mo_nearpd.R.
const REPRO8 = `S1,A,B,NA,NA,-0.3,0.1,-1.2,0.1
S2,A,B,NA,NA,0.4,0.1,-0.7,0.1
S3,A,B,NA,NA,-0.8,0.1,-0.5,0.1
S4,A,B,-0.3,0.1,NA,NA,0.4,0.1
S5,A,B,-1.4,0.1,NA,NA,-0.4,0.1
S6,A,B,1.7,0.1,NA,NA,-0.1,0.1
S7,A,B,2,0.1,1.6,0.1,NA,NA
S8,A,B,1,0.1,0.7,0.1,NA,NA
S9,A,B,-0.2,0.1,-1,0.1,NA,NA
S10,A,B,0.4,0.1,0,0.1,-0.7,0.1
S11,A,B,-1.4,0.1,-1.8,0.1,-1.5,0.1
S12,A,B,-1.2,0.1,-1.3,0.1,-1.1,0.1`;
function csvStudies(src, K) {
  const num = x => (x === 'NA' ? NaN : Number(x)), by = {}, order = [];
  for (const l of src.split('\n')) {
    const c = l.split(','), o = [];
    for (let k = 0; k < K; k++) o.push({ yi: num(c[3 + 2 * k]), sei: num(c[4 + 2 * k]) });
    if (!by[c[0]]) { by[c[0]] = []; order.push(c[0]); }
    by[c[0]].push({ trtA: c[1], trtB: c[2], outcomes: o });
  }
  return order.map(id => ({ id, contrasts: by[id] }));
}
function symEig(A) {                                    // Jacobi eigenvalues of a small symmetric matrix (test helper)
  const n = A.length, M = A.map(r => r.slice());
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += M[i][j] * M[i][j];
    if (off < 1e-30) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(M[p][q]) < 1e-300) continue;
      const th = (M[q][q] - M[p][p]) / (2 * M[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), sn = t * c;
      for (let k = 0; k < n; k++) { const a = M[k][p], b = M[k][q]; M[k][p] = c * a - sn * b; M[k][q] = sn * a + c * b; }
      for (let k = 0; k < n; k++) { const a = M[p][k], b = M[q][k]; M[p][k] = c * a - sn * b; M[q][k] = sn * a + c * b; }
    }
  }
  return M.map((r, i) => r[i]).sort((a, b) => b - a);
}
// Every ok:true fit: every non-reference SE finite and > 0, CI of positive width, Sigma_RE^outcomes positive semidefinite.
function assertSound(f, what) {
  if (!f.ok) return;
  for (let k = 0; k < f.K; k++) for (const t of f.treatments.slice(1)) {
    const e = f.effects[k][t];
    assert.ok(Number.isFinite(e.se) && e.se > 0 && e.ci_hi > e.ci_lo, `${what}: outcome ${k + 1} ${t} SE ${e.se}`);
  }
  const ev = symEig(f.Sigma_RE_outcomes);
  assert.ok(ev[ev.length - 1] > -1e-10, `${what}: Sigma_RE^outcomes min eigenvalue ${ev[ev.length - 1]}`);
}
test('multi-outcome-nma: 3 outcomes with missing data - nearest correlation matrix (R nearPD), warning, positive SE', () => {
  const f = MO.fit(csvStudies(REPRO8, 3), ['A', 'B'], { K: 3 });
  assert.equal(f.ok, true, f.error);
  assertSound(f, 'repro');
  const S = [[1.677500000000000, 1.310275855805529, 0.327085767557442],
    [1.310275855805529, 1.136944444444445, 0.429404482416208],
    [0.327085767557442, 0.429404482416208, 0.330277777777778]];   // diag(tau) nearPD(R, corr = TRUE) diag(tau)
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) close(f.Sigma_RE_outcomes[i][j], S[i][j], 1e-6, `Sigma[${i}][${j}]`);
  assert.ok((f.warnings || []).some(w => /nearest valid correlation matrix/.test(w) && /-0\.04/.test(w)), JSON.stringify(f.warnings));
  const p = loadPage('multi-outcome-nma/index.html', { shared: ['shared/multi-outcome-nma.js'], pick: sc => sc.includes('AlmMultiOutcomeNMA.fit') });
  p.el('src').value = REPRO8; p.el('f-ref').value = 'A'; p.fire('btn-run');
  assert.match(text(p.el('meta').innerHTML), /nearest valid correlation matrix/);
  assert.doesNotMatch(text(p.ctx.document.querySelector('#effects tbody').innerHTML), /0\.0000/);
});
test('multi-outcome-nma: no ok:true fit has an SE of 0 or a non-PSD Sigma (seeded random 3-outcome networks, missing outcomes)', () => {
  const R = rng(904);
  let fits = 0, adjusted = 0;
  for (let n = 0; n < 150; n++) {
    const T = ['A', 'B', 'C'].slice(0, R() < 0.5 ? 2 : 3), studies = [];
    const m = 6 + Math.floor(R() * 10);
    for (let i = 0; i < m; i++) {
      const a = T[Math.floor(R() * T.length)]; let b = T[Math.floor(R() * T.length)]; if (a === b) b = T[(T.indexOf(a) + 1) % T.length];
      const miss = Math.floor(R() * 4);                                   // 3 = none missing
      studies.push({ id: 'S' + i, contrasts: [{ trtA: a, trtB: b, outcomes: [0, 1, 2].map(k => (k === miss ? { yi: NaN, sei: NaN }
        : { yi: Math.round((R() * 4 - 2) * 10) / 10, sei: 0.05 + Math.round(R() * 30) / 100 })) }] });
    }
    const f = MO.fit(studies, T, { K: 3 });
    if (f.ok) fits++;
    if ((f.warnings || []).length) adjusted++;
    assertSound(f, 'network ' + n);
  }
  assert.ok(fits > 100, 'fits ' + fits);
  assert.ok(adjusted > 0, 'some networks needed the adjustment: ' + adjusted);
});
// Codex note on shared/nmi.js: [1|X] with x1 + x2 = 1 in decimals (.1+.9, .2+.8, .3+.7) is rank-deficient, but the
// absolute-pivot inverse found it full rank and returned 0.8 at x* = (.2, .8). R 4.6.0 lm(y ~ x1 + x2) aliases x2:
// prediction 1.000000000000, independent-sandwich SE 0.057735026919.
test('nmi: decimal collinear subgroups are detected as rank-deficient (R lm 1.0, SE 0.057735026919)', () => {
  const r = NMI.interpolateStudy({ X: [[0.1, 0.9], [0.2, 0.8], [0.3, 0.7]], TE: [0, 1, 2], se: [0.1, 0.1, 0.1] }, [0.2, 0.8], { points: 'subgroups' });
  assert.equal(r.degenerate, true); assert.equal(r.basis, 'estimable');
  close(r.TE, 1.0, 1e-9, 'TE'); close(r.se, 0.057735026919, 1e-9, 'se');
  const ok = NMI.interpolateStudy({ X: [[0.1, 0.9], [0.2, 0.7], [0.3, 0.75]], TE: [0, 1, 2], se: [0.1, 0.1, 0.1] }, [0.2, 0.8], { points: 'subgroups' });
  assert.equal(ok.degenerate, false, 'a full-rank decimal design still takes the regression path');
});

// ---------------------------------------------------------------- PR 904 review round 9
// The round-8 rank test ran on unscaled columns, so a small but independent modifier ([0], [1e-10]) was judged
// rank-deficient: 1, SE 0.0707 instead of 0, SE 0.1 (main and the same call with 1 in place of 1e-10 were right).
// Rank, constancy and estimability are now decided on the design in unit-free form. Property: rescaling any modifier
// column by 1e-10, 3.7 or 1e10, shifting it by a constant (x' = a (x + b), target likewise), or permuting the subgroups
// leaves the effect and SE unchanged to 1e-10 relative, and a refusal stays a refusal.
const NMI_CASES = [
  { name: 'round 9: small independent modifier', X: [[0], [1e-10]], TE: [0, 2], se: [0.1, 0.1], x: [0], want: [0, 0.1] },
  { name: 'round 8: decimal collinear', X: [[0.1, 0.9], [0.2, 0.8], [0.3, 0.7]], TE: [0, 1, 2], se: [0.1, 0.1, 0.1], x: [0.2, 0.8], want: [1, 0.057735026919] },
  { name: 'full rank, two modifiers', X: [[0.1, 0.9], [0.2, 0.7], [0.3, 0.75], [0.6, 0.2]], TE: [0, 1, 2, 0.5], se: [0.1, 0.2, 0.15, 0.3], x: [0.25, 0.5] },
  { name: 'collinear, estimable target', X: [[0, 0], [1, 1], [0.5, 0.5], [1, 1]], TE: [0, 2, 0.7, 1.6], se: [0.1, 0.2, 0.3, 0.25], x: [0.25, 0.25] },
  { name: 'collinear, target off the line', X: [[0, 0], [1, 1]], TE: [0, 2], se: [0.1, 0.1], x: [1, 0], refused: true },
  { name: 'one constant modifier, target at it', X: [[0.4, 0], [0.4, 1], [0.4, 0.5]], TE: [0, 1, 0.6], se: [0.1, 0.1, 0.2], x: [0.4, 0.3] },
  { name: 'one constant modifier, target off it', X: [[0.4, 0], [0.4, 1], [0.4, 0.5]], TE: [0, 1, 0.6], se: [0.1, 0.1, 0.2], x: [0.5, 0.3], refused: true },
];
test('nmi: interpolation is invariant to modifier units, shifts and subgroup order (rounds 8 and 9)', () => {
  const sub = { points: 'subgroups' }, R = rng(909);
  const rel = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-10 * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);
  for (const c of NMI_CASES) {
    const base = NMI.interpolateStudy({ X: c.X, TE: c.TE, se: c.se }, c.x, sub);
    if (c.refused) { assert.ok(base.error, c.name + ' refused'); } else assert.ok(!base.error, c.name + ': ' + base.error);
    if (c.want) { rel(base.TE, c.want[0], c.name + ' TE'); rel(base.se, c.want[1], c.name + ' se'); }
    for (let v = 0; v < 30; v++) {
      const p = c.X[0].length, a = [], b = [];
      for (let j = 0; j < p; j++) { a.push([1e-10, 3.7, 1e10, 1][Math.floor(R() * 4)]); b.push([0, 5, -2.5][Math.floor(R() * 3)]); }
      const tf = row => row.map((x, j) => a[j] * (x + b[j]));
      const idx = c.X.map((_, i) => i);
      for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
      const r = NMI.interpolateStudy({ X: idx.map(i => tf(c.X[i])), TE: idx.map(i => c.TE[i]), se: idx.map(i => c.se[i]) }, tf(c.x), sub);
      const what = `${c.name} [a ${a} b ${b} order ${idx}]`;
      if (c.refused) { assert.ok(r.error, what + ' refused'); continue; }
      assert.ok(!r.error, what + ': ' + r.error);
      rel(r.TE, base.TE, what + ' TE'); rel(r.se, base.se, what + ' se');
    }
  }
});

// ---------------------------------------------------------------- PR 904 review round 10
// (1) Constancy was magnitude-relative, so X = [[1000], [1000.0000000001]] (two distinct levels) was called constant:
//     1, SE 0.0707 instead of 0, SE 0.1. Two distinct doubles are distinct data: a column is constant only if max === min.
// (2) cov "minnorm" passed the unit-free rank test but solved the raw normal equations: olsBeta returned null and
//     interpolateStudy threw. Every mode now solves on the unit-free design and refuses, never throws.
// Property: data placed at an origin O (0, 1e3, 1e12, 2**40) with tiny spreads (1e-10, i/1024) gives the same effect as
// the exactly-computed offsets x - O, in every cov mode. The point estimate (and the independent SE) must agree to
// 1e-10 relative. The min-norm SE is the reference's origin-dependent construction: a minimum-norm solution is not
// shift-invariant, and the reference then shifts a non-PSD C's diagonal (main: x = 0, 1 gives SE 0.100005 at x* = 0;
// x = 1000, 1001 gives 3.317). For it the test asserts no exception and a finite positive SE (or a refusal).
test('nmi: distinct close levels are distinct; every cov mode survives large origins and tiny spreads without throwing', () => {
  const sub = { points: 'subgroups' };
  const r1 = NMI.interpolateStudy({ X: [[1000], [1000.0000000001]], TE: [0, 2], se: [0.1, 0.1] }, [1000], sub);
  close(r1.TE, 0, 1e-9, 'round 10 (1) TE'); close(r1.se, 0.1, 1e-9, 'round 10 (1) se');
  const r2 = NMI.interpolateStudy({ X: [[1000], [1000.000001]], TE: [0, 2], se: [0.1, 0.1] }, [1000], { points: 'subgroups', cov: 'minnorm' });
  // Round 11: the min-norm system M2 for these levels has singular-value ratio 1.0e-12 (rows [1, 1e6, 2000] and
  // [1, 1e6 + 0.002, 2000.000002]), at the refusal threshold; a result must be the reference construction (3.318, as
  // at x = 1000, 1001), else a refusal.
  if (r2.error) assert.match(r2.error, /cannot be interpolated/);
  else { close(r2.TE, 0, 1e-9, 'round 10 (2) TE'); close(r2.se, 3.31813, 1e-4, 'round 10 (2) se'); }
  const rel = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-10 * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);
  const designs = [
    { d: [[0], [1], [3]], TE: [0, 2, 3.5], se: [0.1, 0.2, 0.15], t: [[2], [1]] },
    { d: [[0, 0], [1, 2], [3, 1], [2, 2]], TE: [0, 2, 3.5, 1], se: [0.1, 0.2, 0.15, 0.3], t: [[1.5, 1], [3, 1]] },
  ];
  for (const O of [0, 1e3, 1e12, 2 ** 40]) for (const sp of [1e-10, 1 / 1024, 3 / 1024]) for (const D of designs) {
    const Xs = D.d.map(r => r.map(v => O + v * sp)), off = Xs.map(r => r.map(v => v - O));       // v - O is exact
    for (const tt of D.t) {
      const ts = tt.map(v => O + v * sp), toff = ts.map(v => v - O);
      for (const cov of ['independent', 'minnorm']) {
        const what = `O ${O} spread ${sp} p ${tt.length} x* ${tt} ${cov}`;
        let a, b;
        assert.doesNotThrow(() => { a = NMI.interpolateStudy({ X: Xs, TE: D.TE, se: D.se }, ts, { points: 'subgroups', cov }); }, what);
        b = NMI.interpolateStudy({ X: off, TE: D.TE, se: D.se }, toff, { points: 'subgroups', cov });
        if (a.error) { assert.equal(cov, 'minnorm', what + ' only min-norm may refuse: ' + a.error); continue; }
        assert.ok(Number.isFinite(a.se) && a.se > 0, what + ' se ' + a.se);
        rel(a.TE, b.TE, what + ' TE');
        if (cov === 'independent') {
          rel(a.se, b.se, what + ' se');
          const row = Xs.findIndex(r => r.every((v, j) => v === ts[j]));
          if (row >= 0 && D.d.length === D.d[0].length + 1) rel(a.se, D.se[row], what + ' se at an observed row of an exact fit');
        }
      }
    }
  }
});

// ---------------------------------------------------------------- PR 904 review round 11
// Saturated full-rank design evaluated at an observed point: X = [[-1,-1],[1,1],[0,2e-7]], target [1,1] must give the
// observed effect 1, SE 0.1; the normal-equation inverse (condition number squared) gave 1.0157, SE 34.38. Every solve
// in nmi.js now uses the SVD of the unit-free design. Property: 300 seeded designs (1-3 modifiers; exact and near
// collinearity; origins up to 2^40, scales 2^-20 to 2^10) against an exact rational solve (BigInt fractions, test only)
// of the same doubles: effect and SE to 1e-8 relative (to max(|effect|, SE)), or a refusal; an exactly non-estimable
// target must be refused. The decimal repros of rounds 8-11 are checked against their intended answers (R lm).
const bgcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
class Fr {
  constructor(n, d = 1n) { if (d < 0n) { n = -n; d = -d; } const g = bgcd(n, d) || 1n; this.n = n / g; this.d = d / g; }
  static of(x) { let m = x, e = 0n; while (!Number.isInteger(m)) { m *= 2; e++; } return new Fr(BigInt(m), 1n << e); }
  add(o) { return new Fr(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o) { return new Fr(this.n * o.d - o.n * this.d, this.d * o.d); }
  mul(o) { return new Fr(this.n * o.n, this.d * o.d); }
  div(o) { return new Fr(this.n * o.d, this.d * o.n); }
  isZero() { return this.n === 0n; }
  eq(o) { return this.n === o.n && this.d === o.d; }
  num() {                                                                   // nearest double, via a 64-bit quotient
    if (this.n === 0n) return 0;
    const neg = this.n < 0n, n = neg ? -this.n : this.n, sh = BigInt(this.d.toString(2).length - n.toString(2).length + 64);
    const q = sh >= 0n ? (n << sh) / this.d : n / (this.d << -sh);
    return (neg ? -1 : 1) * Number(q) * Math.pow(2, -Number(sh));
  }
}
const F0 = new Fr(0n), F1 = new Fr(1n);
function frSolve(A, b) {                                                    // exact Gauss-Jordan; null if singular
  const n = A.length, M = A.map((r, i) => r.concat([b[i]]));
  for (let c = 0; c < n; c++) {
    const pr = M.findIndex((r, i) => i >= c && !r[c].isZero()); if (pr < 0) return null;
    [M[c], M[pr]] = [M[pr], M[c]];
    for (let i = 0; i < n; i++) if (i !== c && !M[i][c].isZero()) { const f = M[i][c].div(M[c][c]); M[i] = M[i].map((v, j) => v.sub(f.mul(M[c][j]))); }
  }
  return M.map((r, i) => r[n].div(r[i]));
}
// Exact OLS + independent sandwich at x* on the doubles given, with R lm's aliasing for exact collinearity.
function exactInterp(X, TE, se, xt) {
  const n = X.length, p = X[0].length, Z = X.map(r => [F1].concat(r.map(Fr.of))), xs = [F1].concat(xt.map(Fr.of));
  const y = TE.map(Fr.of), w2 = se.map(v => Fr.of(v).mul(Fr.of(v)));
  if (X[0].every((_, j) => X.every(r => r[j] === X[0][j]))) {                 // every modifier constant: IV pool
    let sw = F0, swy = F0; for (let i = 0; i < n; i++) { const w = F1.div(w2[i]); sw = sw.add(w); swy = swy.add(w.mul(y[i])); }
    return { pooled: true, TE: swy.div(sw).num(), se: Math.sqrt(F1.div(sw).num()) };
  }
  const G = (S, T) => S.map(a => T.map(b => Z.reduce((acc, r) => acc.add(r[a].mul(r[b])), F0)));
  const S = [];
  for (let j = 0; j <= p; j++) { const T = S.concat([j]); if (frSolve(G(T, T), T.map(() => F1))) S.push(j); }
  for (let j = 0; j <= p; j++) {
    if (S.includes(j)) continue;
    const c = frSolve(G(S, S), G(S, [j]).map(r => r[0]));
    if (!S.reduce((acc, s, q) => acc.add(xs[s].mul(c[q])), F0).eq(xs[j])) return { refused: true };
  }
  const h = frSolve(G(S, S), S.map(s => xs[s]));
  let pt = F0, v = F0;
  for (let i = 0; i < n; i++) { const a = S.reduce((acc, s, q) => acc.add(Z[i][s].mul(h[q])), F0); pt = pt.add(a.mul(y[i])); v = v.add(a.mul(a).mul(w2[i])); }
  return { TE: pt.num(), se: Math.sqrt(v.num()), rankDeficient: S.length <= p };
}
test('nmi: every solve matches an exact rational solve to 1e-8, or refuses (300 seeded designs + rounds 8-11)', () => {
  const sub = { points: 'subgroups' };
  // Repros with their intended (decimal-data) answers.
  const R11 = NMI.interpolateStudy({ X: [[-1, -1], [1, 1], [0, 2e-7]], TE: [0, 1, 2], se: [0.1, 0.1, 0.1] }, [1, 1], sub);
  close(R11.TE, 1, 1e-8, 'round 11 TE'); close(R11.se, 0.1, 1e-8, 'round 11 se');
  const R8 = NMI.interpolateStudy({ X: [[0.1, 0.9], [0.2, 0.8], [0.3, 0.7]], TE: [0, 1, 2], se: [0.1, 0.1, 0.1] }, [0.2, 0.8], sub);
  close(R8.TE, 1, 1e-8, 'round 8 TE'); close(R8.se, 0.057735026919, 1e-8, 'round 8 se');
  for (const X of [[[0], [1e-10]], [[1000], [1000.0000000001]]]) {
    const r = NMI.interpolateStudy({ X, TE: [0, 2], se: [0.1, 0.1] }, X[0], sub);
    close(r.TE, 0, 1e-8, 'rounds 9/10 TE ' + X); close(r.se, 0.1, 1e-8, 'rounds 9/10 se ' + X);
  }
  const R = rng(1111), pick = a => a[Math.floor(R() * a.length)];
  let compared = 0, compInd = 0, refusedOk = 0, worst = 0; const refusedBy = {};
  for (let t = 0; t < 300; t++) {
    const p = 1 + Math.floor(R() * 3), n = p + Math.floor(R() * 4) + (R() < 0.15 ? 0 : 1);
    const D = []; for (let i = 0; i < n; i++) { const r = []; for (let j = 0; j < p; j++) r.push(Math.round(R() * 128 - 64) / 16); D.push(r); }
    const kind = pick(['free', 'exact', 'near']);
    if (p >= 2 && kind !== 'free') {                                        // last column = dyadic combination (+ noise)
      const c = D[0].slice(0, p - 1).map(() => Math.round(R() * 8 - 4) / 4), c0 = Math.round(R() * 8 - 4) / 4;
      const eps = kind === 'exact' ? 0 : pick([1e-2, 1e-4, 1e-6]);
      for (const r of D) r[p - 1] = c0 + r.slice(0, p - 1).reduce((s, v, j) => s + c[j] * v, 0) + (eps ? eps * (R() - 0.5) : 0);
    }
    const TE = D.map(() => Math.round(R() * 400 - 200) / 100), se = D.map(() => 0.05 + Math.round(R() * 40) / 100);
    const tk = pick(['row', 'mix', 'free']), w = D.map(() => R()), sw = w.reduce((a, b) => a + b, 0);
    const xt0 = tk === 'row' ? D[Math.floor(R() * n)].slice() : tk === 'mix' ? D[0].map((_, j) => Math.round(16 * D.reduce((s, r, i) => s + w[i] * r[j], 0) / sw) / 16)
      : D[0].map(() => Math.round(R() * 128 - 64) / 16);
    if (tk === 'mix' && kind === 'exact') for (let j = 0; j < p; j++) xt0[j] = D.reduce((s, r, i) => s + (i < 2 ? 0.5 : 0) * r[j], 0);
    // origin and scale per column; kept so that every x = O + sc * d is an exact double (exact collinearity survives).
    const os = D[0].map(() => { for (;;) { const O = pick([0, 2 ** 10, 2 ** 30, 2 ** 40]), sc = pick([2 ** -20, 2 ** -6, 1, 2 ** 10]); if (Math.log2(O || 1) + 12 - Math.log2(sc) <= 52 || kind === 'near') return [O, sc]; } });
    const tf = r => r.map((v, j) => os[j][0] + os[j][1] * v), X = D.map(tf), xt = tf(xt0);
    const ex = exactInterp(X, TE, se, xt);
    for (const cov of ['independent', 'minnorm']) {
      let r; assert.doesNotThrow(() => { r = NMI.interpolateStudy({ X, TE, se }, xt, { points: 'subgroups', cov }); }, `design ${t} ${cov}`);
      const what = `design ${t} (${kind}, p ${p}, n ${n}, target ${tk}, ${cov}) ${JSON.stringify({ X, TE, se, xt })}`;
      if (ex.refused) { assert.ok(r.error, what + ' must be refused (not estimable)'); refusedOk++; continue; }
      if (r.error) { (refusedBy[cov] = refusedBy[cov] || []).push(what); continue; }
      const tol = 1e-8 * Math.max(Math.abs(ex.TE), ex.se);
      assert.ok(Math.abs(r.TE - ex.TE) <= tol, `${what} TE ${r.TE} vs exact ${ex.TE}`);
      worst = Math.max(worst, Math.abs(r.TE - ex.TE) / Math.max(Math.abs(ex.TE), ex.se));
      if (cov === 'independent') {
        assert.ok(Math.abs(r.se - ex.se) <= 1e-8 * ex.se, `${what} se ${r.se} vs exact ${ex.se}`);
        worst = Math.max(worst, Math.abs(r.se - ex.se) / ex.se); compInd++;
      } else assert.ok(Number.isFinite(r.se) && r.se > 0, what + ' min-norm se ' + r.se);
      compared++;
    }
  }
  const mn = (refusedBy.minnorm || []).length;
  console.log(`  exact-reference: ${compared} compared (${compInd} independent), ${refusedOk} correctly refused, min-norm refused ${mn} estimable, worst rel err ${worst.toExponential(2)}`);
  // The independent (default) mode must never refuse an estimable design here: every one of these is well inside
  // the 1e-12 singular-value threshold. Min-norm refuses when its raw-parameter system is rank-deficient (more design
  // rows than unknowns) or ill-conditioned (large origins), as the reference construction is then undefined.
  assert.equal((refusedBy.independent || []).length, 0, (refusedBy.independent || []).slice(0, 3).join('\n'));
  assert.ok(compInd > 250, 'independent compared ' + compInd);
});

// ---------------------------------------------------------------- PR 904 review round 12
// The bus wrote each study's design as its arm names joined by ":", so the two-arm studies A vs B:C and A:B vs C both
// became "A:B:C", and the multi-arm guard refused a valid two-arm network. The bus now writes an unambiguous arm-set
// identity (each name with "\" and ":" escaped, then ":"-joined; unchanged for names without them).
test('nma-global-inconsistency: two-arm bus studies whose names hold ":" are not read as one multi-arm design (Codex repro)', () => {
  const p = NGI(), M = p.ctx.MaComparisons, arm = t => ({ treatment: t, mean: 0, sd: 1, n: 100 });
  const env = { effectMeasure: 'MD', studies: [['A', 'B:C'], ['A:B', 'C'], ['A', 'C'], ['A:B', 'B:C']].map((a, i) => ({ id: 'S' + (i + 1), arms: a.map(arm) })) };
  const out = ngiRun(p, p.ctx.__almNgiBusText(M.toContrasts(env)));
  assert.ok(out.r, out.msg);
  assert.deepEqual([...out.r.trts].sort(), ['A', 'A:B', 'B:C', 'C']);
  assert.doesNotMatch(out.msg, /multi-arm/);
  // a real 3-arm bus study is still refused
  const three = { effectMeasure: 'MD', studies: [{ id: 'T', arms: ['A', 'B', 'C'].map(arm) }, { id: 'U', arms: ['A', 'B'].map(arm) }] };
  assert.match(ngiRun(p, p.ctx.__almNgiBusText(M.toContrasts(three))).msg, /multi-arm/);
});
test('nma-global-inconsistency: treatment names holding ":", ",", "|", "\\" or spaces never change the fit (bus import)', () => {
  const p = NGI(), M = p.ctx.MaComparisons, R = rng(1212);
  const arm = (t, mean) => ({ treatment: t, mean, sd: 1, n: 100 });
  const base = ['A', 'B', 'C', 'D'];
  const odd = [['A:B', 'B|C', 'C, D', 'D E'], ['x:', ':x', 'x\\:y', 'x:y'], ['p q', 'p:q', 'p, q', 'p|q'], ['1', '1:1', '1:1:1', '1\\1'],
    ['A', 'B:C', 'A:B', 'C'], ['x', 'y:z', 'x:y', 'z']];   // last two: studies 0-1 and 2-3 both joined to "A:B:C" / "x:y:z" before
  for (let n = 0; n < 12; n++) {
    const studies = [];
    for (let i = 0; i < 9; i++) {
      const a = Math.floor(R() * 4); let b = Math.floor(R() * 4); if (a === b) b = (a + 1 + Math.floor(R() * 3)) % 4;
      studies.push({ id: 'S' + i, arms: [arm(a, Math.round(R() * 100) / 100), arm(b, Math.round(R() * 100) / 100)] });
    }
    for (const [i, j] of [[0, 1], [1, 2], [2, 3], [0, 3]]) studies.push({ id: 'L' + i + j, arms: [arm(i, R()), arm(j, R())] });
    const named = names => ({ effectMeasure: 'MD', studies: studies.map(s => ({ id: s.id, arms: s.arms.map(a => arm(names[a.treatment], a.mean)) })) });
    const ref = ngiRun(p, p.ctx.__almNgiBusText(M.toContrasts(named(base))));
    assert.ok(ref.r, ref.msg);
    for (const names of odd) {
      const o = ngiRun(p, p.ctx.__almNgiBusText(M.toContrasts(named(names))));
      assert.ok(o.r, names + ': ' + o.msg);
      for (const k of ['dQ', 'dDf', 'p']) assert.ok(Math.abs(o.r[k] - ref.r[k]) < 1e-12 || o.r[k] === ref.r[k], `${names} ${k} ${o.r[k]} vs ${ref.r[k]}`);
      assert.equal(o.r.trts.length, 4, names.join(' / '));
    }
  }
});

// ---------------------------------------------------------------- PR 904 review (Gemini, b72f5fe1)
// cross-design and cross-network allowed a header on any line before the first data or refused row, so after line 1
// was skipped as a header, "Study 1, unavailable, unavailable, rct" on line 2 was skipped too instead of refused. Only
// the first non-blank, non-comment line can be a header, on every page this PR touches.
test('only the first content line can be a header, on all five text-input pages', () => {
  const cases = [];
  const ngi = NGI();
  cases.push(['nma-global-inconsistency', TRI, ['A, B, unavailable, unavailable', 'treat1, treat2, logOR, seTE'], 'C, D, unavailable, unavailable',
    src => { const o = ngiRun(ngi, src); return { ok: !!o.r, msg: o.msg }; }]);
  for (const [page, engine, fn] of [['cross-design', 'shared/cross-design.js', '__almLastCrossDesign'], ['cross-network', 'shared/cross-network-synthesis.js', '__almLastCrossNetwork']]) {
    const q = loadPage(page + '/index.html', { shared: [engine], pick: s => s.includes('function strictNum') });
    cases.push([page, 'A, -0.1, 0.01, rct\nA, -0.2, 0.02, rct\nA, -0.3, 0.02, obs',
      ['A, unavailable, unavailable, rct', page === 'cross-design' ? 'label, yi, vi, design' : 'contrast, yi, vi, design'], 'Study 1, unavailable, unavailable, rct',
      src => { q.el('src').value = src; q.fire('btn-run'); return { ok: !!q.ctx[fn](), msg: text(q.ctx.document.querySelector('#results tbody').innerHTML) }; }]);
  }
  const mo = loadPage('multi-outcome-nma/index.html', { shared: ['shared/multi-outcome-nma.js'], pick: s => s.includes('AlmMultiOutcomeNMA.fit') });
  mo.el('f-ref').value = 'A';
  cases.push(['multi-outcome-nma', BASE.map(r => r.join(', ')).join('\n'), ['S0, A, B, unavailable, unavailable', 'study, trtA, trtB, y1, se1'], 'S9, A, B, unavailable, unavailable',
    src => { mo.el('src').value = src; mo.fire('btn-run'); return { ok: /m = \d+ studies/.test(text(mo.el('meta').innerHTML)), msg: text(mo.el('meta').innerHTML) }; }]);
  const qm = loadPage('quantile-ma/index.html', { shared: ['shared/ma-core.js', 'shared/quantile-ma-v1.js'], pick: s => s.includes('AlmQuantileMA.analyze') });
  qm.el('f-quantiles').value = '0.25, 0.75';
  cases.push(['quantile-ma', 'S1, -1, 0.5, -3, 0.5\nS2, -3, 0.6, -2, 0.4\nS3, 0.5, 0.7, -4, 0.6', ['label, est, SE, est, SE'],
    'S9, unavailable, unavailable, unavailable, unavailable',
    src => { qm.el('f-data').value = src; qm.fire('btn-run'); return { ok: !!qm.ctx.__lastQMA, msg: text(qm.el('result').innerHTML) }; }]);
  for (const [page, data, firsts, words, run] of cases) {
    for (const h of firsts) {
      assert.ok(run(h + '\n' + data).ok, `${page}: "${h}" on line 1 is read as a header`);
      const two = run(h + '\n' + words + '\n' + data);
      assert.ok(!two.ok, `${page}: after "${h}", line 2 "${words}" must be refused, not skipped as a second header`);
      assert.match(two.msg, /Line 2\b/, page + ': ' + two.msg);
      const blank = run(h + '\n\n' + words + '\n' + data);                  // a blank line does not reopen the header slot
      assert.ok(!blank.ok, `${page}: after "${h}" and a blank line, "${words}" must be refused`);
      assert.match(blank.msg, /Line 3\b/, page + ': ' + blank.msg);
    }
    const mid = run(data + '\n' + words);
    assert.ok(!mid.ok, `${page}: a word row after data is refused`);
  }
});

// cross-design wrote the engine's warning into innerHTML unescaped. Its warnings are fixed strings today, so this
// guards the next one that quotes input.
test('cross-design page: a pooled result warning is escaped in the results row', () => {
  const src = readFileSync(new URL('../../../../cross-design/index.html', import.meta.url), 'utf8');
  const row = src.slice(src.indexOf('function rowHtml('), src.indexOf('function rowHtml(') + 400);
  assert.match(row, /esc\(result\.warning\)/, 'the warning goes through esc()');
  assert.doesNotMatch(row, /"<small>" \+ result\.warning/, 'no raw warning in the row');
});
