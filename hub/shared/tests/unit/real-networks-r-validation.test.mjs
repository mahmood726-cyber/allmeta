// The B10 network pages on REAL networks. Fixture: real-networks-r-validation.json, written by
// real-networks-r-validation.R from the 14 network meta-analysis data sets shipped with netmeta 3.4 (Baker 2009,
// Dogliotti 2014, Dong 2013, Franchini 2012, Gurusamy 2011, Linde 2015 response and remission, Linde 2016, Senn 2013,
// Stowe 2010, Woods 2010, dietary fat, Parkinson, smoking cessation; binary, continuous and rate outcomes, 4 to 22
// treatments, 5 to 124 contrast rows). Each data set is turned into contrast rows by meta::pairwise; every row is its
// own two-arm study (the pages read rows, not arms). The synthetic corpora beside this file show the pages equal R on
// built networks; this one shows it on networks nobody built for the test.
//   bayesian-nma            netmeta(random, DL) effects, SEs, tau2, I2, P-scores (netrank) in both directions
//   nma-global-inconsistency netmeta + decomp.design(): Q total / within / between designs, df, p
//   bucher                   metafor::rma(FE) per link, indirect difference, SE, 95% CI, p; netmeta on the two links
//   multi-outcome-nma        Linde 2015 response + remission (+ dropout): the R reference of multi-outcome-nma-r-validation.R
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { loadPage, text } from './helpers/page-vm.mjs';

const require = createRequire(import.meta.url);
const FX = JSON.parse(readFileSync(new URL('./real-networks-r-validation.json', import.meta.url), 'utf8'));
const NMA = FX.sections.nma, BUC = FX.sections.bucher, MO = FX.sections.mo;
const rel = (a, b, floor) => Math.abs(a - b) / Math.max(Math.abs(b), floor);
const stats = {};
const bump = (k, v) => { if (!(stats[k] >= v)) stats[k] = v; };
const src = (c, sep = ', ') => c.t1.map((a, i) => `${a}${sep}${c.t2[i]}${sep}${c.te[i]}${sep}${c.se[i]}`).join('\n');

test('real-network fixture: 14 data sets, every one fitted by netmeta', () => {
  assert.equal(NMA.length, 14);
  assert.deepEqual(NMA.filter(c => c.error).map(c => c.id), []);
  assert.ok(BUC.length >= 30, `bucher triples: ${BUC.length}`);
  assert.equal(MO.length, 2);
  assert.ok(NMA.some(c => c.trts.length >= 20) && NMA.some(c => c.trts.length === 4));
});

test('bayesian-nma: effects, SEs, tau2, I2 and SUCRA (= P-score, both directions) equal netmeta/netrank on every real network', () => {
  const p = loadPage('bayesian-nma/index.html', { shared: ['shared/upper-tail.js'], pick: s => s.includes('function fitNMA(') });
  for (const c of NMA) {
    for (const [dir, key] of [['negative', 'pscore_small'], ['positive', 'pscore_large']]) {
      const r = p.ctx.__almBNMA(src(c), c.ref, dir);
      assert.equal(r.refTrt, c.ref, c.id);
      c.trts.forEach((t, i) => {
        const ds = Math.abs(r.sucra[t] - c[key][i]); bump('sucra', ds);
        assert.ok(ds < 1e-8, `${c.id} ${dir} SUCRA ${t}: ${r.sucra[t]} vs netrank ${c[key][i]}`);
        if (t === c.ref) return;
        const d = Math.max(rel(r.estimates[t].est, c.est[i], 1e-3), rel(r.estimates[t].se, c.se_est[i], 1e-300)); bump('est_se', d);
        assert.ok(d < 1e-7, `${c.id} ${t} vs ${c.ref}: ${r.estimates[t].est} (${r.estimates[t].se}) vs netmeta ${c.est[i]} (${c.se_est[i]})`);
      });
      const dt = Math.abs(r.tau2 - c.tau2) / Math.max(c.tau2, 1e-6); bump('tau2', dt);
      assert.ok(dt < 1e-7, `${c.id} tau2 ${r.tau2} vs ${c.tau2}`);
      if (c.I2 !== null) { const di = Math.abs(r.I2 / 100 - c.I2); bump('I2', di); assert.ok(di < 1e-8, `${c.id} I2 ${r.I2} vs ${c.I2}`); }
    }
  }
});

test('nma-global-inconsistency: Q total / within / between designs, df and p equal netmeta decomp.design on every real network', () => {
  const p = loadPage('nma-global-inconsistency/index.html', { pick: s => s.includes('function pchi(') });
  for (const c of NMA) {
    p.ctx.__almNgiLoad(c.t1.map((a, i) => `${a},${c.t2[i]},${c.te[i]},${c.se[i]}`).join('\n'));
    const r = p.ctx._almLastNgi();
    assert.ok(r, `${c.id}: page refused: ${text(p.el('lr-result').innerHTML)}`);
    const N = c.decomp;
    const dq = Math.max(rel(r.cons.Q, N.Q_total, 1e-6), rel(r.full.Q, N.Q_within, 1e-6), rel(r.dQ, N.Q_between, 1e-6)); bump('gi_Q', dq);
    assert.ok(dq < 1e-7, `${c.id}: Q ${r.cons.Q}/${r.full.Q}/${r.dQ} vs netmeta ${N.Q_total}/${N.Q_within}/${N.Q_between}`);
    assert.equal(r.cons.df, N.df_total, `${c.id} df total`); assert.equal(r.full.df, N.df_within, `${c.id} df within`); assert.equal(r.dDf, N.df_between, `${c.id} df between`);
    if (N.p_between === null) assert.ok(!(r.p < 1), `${c.id}: p ${r.p} where netmeta has none`);
    else { const dp = rel(r.p, N.p_between, 1e-300); bump('gi_p', dp); assert.ok(dp < 1e-6, `${c.id} p ${r.p} vs ${N.p_between}`); }
  }
});

test('bucher: link pools, indirect estimate, SE, 95% interval and p equal metafor (and netmeta) on triples taken from real networks', () => {
  const E = require('../../../../bucher/contrast-engine.js');
  for (const c of BUC) {
    // the engine takes the sub-network of the chosen A, B and C (it refuses other treatments), as the page's selection does
    const inABC = t => t === c.A || t === c.B || t === c.C;
    const rows = c.study.map((s, i) => ({ study: s, treat1: c.t1[i], treat2: c.t2[i], TE: c.TE[i], seTE: c.se[i] })).filter(r => inABC(r.treat1) && inABC(r.treat2));
    const r = (E.compute || E.AlmBucher?.compute)(rows, { A: c.A, B: c.B, C: c.C });
    for (const [k, ref] of [['AC', c.AC], ['BC', c.BC]]) {
      const d = Math.max(rel(r[k].mu, ref[0], 1e-3), rel(r[k].se, ref[1], 1e-300)); bump('bucher_link', d);
      assert.ok(d < 1e-9, `${c.id} ${k}: ${r[k].mu} (${r[k].se}) vs rma ${ref[0]} (${ref[1]})`);
      assert.equal(r[k].n, ref[2], `${c.id} ${k} n`);
    }
    const d1 = rel(r.indirect.mu, c.mu, 1e-3), d2 = rel(r.indirect.se, c.se_ind, 1e-300); bump('bucher_ind', Math.max(d1, d2));
    assert.ok(d1 < 1e-9 && d2 < 1e-9, `${c.id}: ${r.indirect.mu} (${r.indirect.se}) vs ${c.mu} (${c.se_ind})`);
    assert.equal(r.excludedDirectAB, c.nAB, `${c.id}: direct A-B rows set aside`);
    if (c.netmeta) {
      const d = Math.max(rel(r.indirect.mu, c.netmeta.mu, 1e-3), rel(r.indirect.se, c.netmeta.se, 1e-300)); bump('bucher_netmeta', d);
      assert.ok(d < 1e-8, `${c.id} netmeta: ${c.netmeta.mu} (${c.netmeta.se}) vs ${r.indirect.mu} (${r.indirect.se})`);
    }
  }
  assert.ok(BUC.filter(c => c.nAB > 0).length >= 3, 'triples with a direct A-B trial that the page sets aside');
});

function studiesOf(c) {
  const by = new Map();
  for (const r of c.rows) {
    if (!by.has(r.study)) by.set(r.study, { id: r.study, contrasts: [] });
    by.get(r.study).contrasts.push({ trtA: r.tA, trtB: r.tB, outcomes: r.y.map((y, k) => (y === null ? null : { yi: y, sei: r.se[k] })) });
  }
  return [...by.values()];
}
test('multi-outcome-nma: Linde 2015 (response, remission, dropout; 66 studies, 9 drug classes, 3-arm studies, missing outcomes) equals the R reference', () => {
  const M = require('../../../../shared/multi-outcome-nma.js');
  for (const c of MO) {
    const f = M.fit(studiesOf(c), c.treatments, { K: c.K });
    assert.ok(f.ok, `${c.id}: ${f.error}`);
    for (let k = 0; k < c.K; k++) {
      const t2 = f.taus[k] * f.taus[k];
      const d = Math.abs(t2 - c.tau2[k]) / Math.max(c.tau2[k], 1e-6); bump('mo_tau2', d);
      assert.ok(d < 1e-7, `${c.id} tau2[${k}] ${t2} vs R ${c.tau2[k]}`);
      for (let j = 0; j < c.K; j++) {
        const ds = Math.abs(f.Sigma_RE_outcomes[k][j] - c.Sigma[k][j]) / 1e-2; bump('mo_sigma', ds);
        assert.ok(ds < 1e-6, `${c.id} Sigma[${k}][${j}] ${f.Sigma_RE_outcomes[k][j]} vs R ${c.Sigma[k][j]}`);
      }
    }
    c.beta.forEach((b, i) => {
      const d1 = Math.abs(f.beta[i] - b) / Math.max(Math.abs(b), 1e-2), d2 = Math.abs(Math.sqrt(f.cov[i][i]) - c.se[i]) / c.se[i];
      bump('mo_beta', Math.max(d1, d2));
      assert.ok(d1 < 1e-6 && d2 < 1e-6, `${c.id} beta[${i}] ${f.beta[i]} (SE ${Math.sqrt(f.cov[i][i])}) vs R ${b} (SE ${c.se[i]})`);
    });
  }
});

test('real networks: largest differences (printed for the record)', () => {
  console.log('real-networks max differences vs R:', JSON.stringify(stats));
});
