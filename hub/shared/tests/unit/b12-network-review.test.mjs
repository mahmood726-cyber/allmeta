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

test('multi-outcome-nma: a multi-arm study whose rows chain (A-B, B-C) is refused, naming the study', () => {
  const f = MO.fit(studies(BASE.concat([['M', 'A', 'B', -0.20, 0.12], ['M', 'B', 'C', -0.30, 0.13]])), ['A', 'B', 'C'], { K: 1 });
  assert.equal(f.ok, false);
  assert.match(f.error, /study M/);
  assert.match(f.error, /same arm/);
});

test('multi-outcome-nma: a 3-arm study given as all three pairs is refused (rows >= arms)', () => {
  const f = MO.fit(studies(BASE.concat([['M', 'A', 'B', -0.20, 0.12], ['M', 'A', 'C', -0.50, 0.13], ['M', 'B', 'C', -0.30, 0.13]])), ['A', 'B', 'C'], { K: 1 });
  assert.equal(f.ok, false);
  assert.match(f.error, /Study M has 3 rows for 3 arms/);
  const dup = MO.fit(studies(BASE.concat([['M', 'A', 'B', -0.20, 0.12], ['M', 'A', 'B', -0.25, 0.12]])), ['A', 'B', 'C'], { K: 1 });
  assert.equal(dup.ok, false);
  assert.match(dup.error, /Study M has 2 rows for 2 arms/);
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
  assert.match(p.html, /k−1 rows with the same study name, every row starting with the same shared arm/);
  p.el('src').value = 'study, trtA, trtB, y1, se1\n' + BASE.map(r => r.join(', ')).join('\n') + '\nM, A, B, -0.20, 0.12\nM, B, C, -0.30, 0.13';
  p.el('f-ref').value = 'A';
  p.fire('btn-run');
  const meta = text(p.el('meta').innerHTML);
  assert.match(meta, /Nothing was calculated\. The rows of study M do not all start with the same arm/);
  assert.equal(text(p.ctx.document.querySelector('#effects tbody').innerHTML), '');
});

// Names come from pasted text; the page writes its messages and tables with innerHTML.
test('multi-outcome-nma page: a study name with markup or & in a refusal is shown as text, not HTML', () => {
  const p = loadPage('multi-outcome-nma/index.html', { shared: ['shared/multi-outcome-nma.js'], pick: s => s.includes('AlmMultiOutcomeNMA.fit') });
  const rest = BASE.map(r => r.join(', ')).join('\n');
  for (const name of ['<img src=x onerror=alert(1)>', 'A & B <2020>']) {
    for (const extra of [
      [[name, 'A', 'B', -0.20, 0.12], [name, 'B', 'C', -0.30, 0.13]],                                   // rows chain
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
  p.el('src').value = rows.map(r => r.join(', ')).join('\n') + '\nM, ' + T + ', A, -0.20, 0.12\nM, C, A, -0.30, 0.13';
  p.el('f-ref').value = T;
  p.fire('btn-run');
  const refusal = p.el('meta').innerHTML;
  assert.match(text(refusal), /do not all start with the same arm/);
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
