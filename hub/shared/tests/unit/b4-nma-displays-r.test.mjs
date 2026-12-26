// nma displays panel (nma/displays-panel.js) against netmeta 3.4 and meta 8.3 on the page's 12 example networks.
// Fixture: nma/validate/displays-reference.json, written by displays-reference.R (+ -build.mjs) from
// displays-input.csv (the page's own example rows).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
globalThis.AlmNmaMultiarm = require('../../../../shared/nma-multiarm-v1.js');
const E = globalThis.AlmNmaMultiarm;
const D = require('../../../../nma/displays-panel.js');
const fx = JSON.parse(read('nma/validate/displays-reference.json'));
const input = read('nma/validate/displays-input.csv').trim().split('\n').slice(1).map((l) => l.split('\t'));
const rowsOf = (id) => input.filter((r) => r[0] === id).map((r) => ({ study: r[1], t1: r[2], t2: r[3], est: +r[4], se: +r[5], v: (+r[5]) ** 2 }));
const IDS = Object.keys(fx.networks), MODELS = ['common', 'random'];
// Tolerance, fixed before comparing: |page - R| / max(1, |R|) <= 1e-9 for everything deterministic.
const TOL = 1e-9, stats = {};
function near(a, b, what, field, tol = TOL) {
  assert.ok(Number.isFinite(a), `${what}: page gives ${a}, R gives ${b}`);
  const d = Math.abs(a - b) / Math.max(1, Math.abs(b)), s = stats[field] || (stats[field] = { n: 0, max: 0, where: '' });
  s.n++; if (d > s.max) { s.max = d; s.where = what; }
  assert.ok(d <= tol, `${what}: page ${a} vs R ${b} (diff ${d})`);
}
// The page's analysis in R's treatment order (R sorts names by locale, JavaScript by code unit).
const cache = {};
function net(id) {
  if (cache[id]) return cache[id];
  const R = fx.networks[id], rows = rowsOf(id), trts = R.net.trts, a = E.analyse(rows, { method: 'DL' });
  assert.ok(a.ok, id + ': ' + a.error);
  assert.deepEqual(a.treatments.slice().sort(), trts.slice().sort(), id + ' treatments');
  const map = trts.map((t) => a.treatments.indexOf(t));
  const M = (L, f) => map.map((i) => map.map((j) => L[f][i][j]));
  return (cache[id] = { R, rows, trts, a, tau2: a.tau2 === null ? 0 : a.tau2, TE: { common: M(a.common, 'TE'), random: M(a.random, 'TE') }, SE: { common: M(a.common, 'seTE'), random: M(a.random, 'seTE') } });
}

test('the fixture is the output of the committed R script on the committed input', () => {
  const md5 = (p) => crypto.createHash('md5').update(read(p).replace(/\r\n/g, '\n')).digest('hex');
  assert.equal(fx.provenance.script_md5, md5('nma/validate/displays-reference.R'));
  assert.equal(fx.provenance.input_md5, md5('nma/validate/displays-input.csv'));
  assert.equal(fx.provenance.netmeta, '3.4.0');
  assert.equal(IDS.length, 12);
  assert.deepEqual(fx.errors, []);
});

test('adjusted standard errors of multi-arm studies and the aggregate hat matrix equal netmeta', () => {
  for (const id of IDS) for (const model of MODELS) {
    const N = net(id), obs = D.prepare(N.rows, N.trts, model === 'random' ? N.tau2 : 0), tag = `${id} ${model}`;
    near(N.tau2, N.R.net.tau2, id + ' tau2', 'tau2');
    obs.forEach((o, k) => { near(o.TE, N.R.net.TE[k], tag + ' TE ' + k, 'TE'); near(o.seAdj, N.R.net['seTE_adj_' + model][k], tag + ' seTE.adj ' + k, 'seTE.adj'); });
    const hat = D.hatMatrix(obs, N.trts), RH = N.R['hat_' + model];
    assert.deepEqual(hat.rows, RH.rows, tag + ' rows'); assert.deepEqual(hat.cols, RH.cols, tag + ' columns');
    hat.H.forEach((row, i) => row.forEach((h, j) => near(h, RH.H[i][j], `${tag} H ${hat.rows[i]} / ${hat.cols[j]}`, 'hat matrix')));
  }
});

test('contribution matrix: shortest path and random walk equal netcontrib()', () => {
  let rwMissing = [];
  for (const id of IDS) for (const model of MODELS) {
    const N = net(id), hat = D.hatMatrix(D.prepare(N.rows, N.trts, model === 'random' ? N.tau2 : 0), N.trts);
    for (const method of ['shortestpath', 'randomwalk']) {
      const RC = N.R[`contrib_${method}_${model}`], c = D.contribution(hat, method), tag = `${id} ${model} ${method}`;
      c.w.forEach((row) => assert.ok(Math.abs(row.reduce((s, x) => s + x, 0) - 1) < 1e-10, tag + ' rows add to 1'));
      if (!RC) { rwMissing.push(tag); continue; }
      assert.deepEqual(c.rows, RC.rows, tag + ' rows'); assert.deepEqual(c.cols, RC.cols, tag + ' columns');
      c.w.forEach((row, i) => row.forEach((w, j) => near(w, RC.w[i][j], `${tag} ${c.rows[i]} / ${c.cols[j]}`, 'contribution ' + method)));
    }
  }
  // R's random walk method lists every simple path; the script leaves it out above 12 treatments (hours). The page
  // computes those too (checked above: rows add to 1).
  assert.ok(rwMissing.every((t) => /randomwalk/.test(t) && /Linde2016/.test(t)), 'only the 22-treatment random walk lacks an R value: ' + rwMissing.join('; '));
});

test('network estimates, forest rows against the reference', () => {
  for (const id of IDS) for (const model of MODELS) {
    const N = net(id), tag = `${id} ${model}`;
    N.TE[model].forEach((row, i) => row.forEach((v, j) => near(v, N.R.net['TE_' + model][i][j], tag + ' TE', 'network TE')));
    const ref = N.trts[0], fo = D.forest(N.a, model, ref, 'name'), L = model === 'random' ? 'random' : 'common';
    fo.rows.forEach((r) => {
      const i = N.trts.indexOf(r.treatment);
      near(r.est, N.R.net['TE_' + L][i][0], tag + ' forest est', 'forest'); near(r.lo, N.R.net['lower_' + L][i][0], tag + ' forest lower', 'forest'); near(r.hi, N.R.net['upper_' + L][i][0], tag + ' forest upper', 'forest');
      if (model === 'random' && r.piLo !== null && N.R.net.lower_predict[i][0] !== null) { near(r.piLo, N.R.net.lower_predict[i][0], tag + ' PI', 'forest prediction interval'); near(r.piHi, N.R.net.upper_predict[i][0], tag + ' PI', 'forest prediction interval'); }
    });
    assert.deepEqual(D.forest(N.a, model, ref, 'effect').rows.map((r) => r.est), fo.rows.map((r) => r.est).sort((x, y) => x - y));
  }
});

test("rank probabilities: netmeta's model exactly (R quadrature) and R's own simulation within simulation error", () => {
  let cells = 0, beyond3 = 0, worst = 0;
  for (const id of IDS) for (const model of MODELS) for (const sv of ['desirable', 'undesirable']) {
    const N = net(id), RR = N.R[`rank_${model}_${sv}`], tag = `${id} ${model} ${sv}`;
    if (RR.var.some((v) => !(v > 0))) { assert.throws(() => D.rankogram(N.trts, N.TE[model], N.SE[model], { smallValues: sv }), /variance that is not positive/, tag); continue; }
    const rk = D.rankogram(N.trts, N.TE[model], N.SE[model], { smallValues: sv });
    rk.variance.forEach((v, i) => near(v, RR.var[i], tag + ' variance', 'rank model variance'));
    rk.theta.forEach((v, i) => near(v, RR.theta[i], tag + ' theta', 'rank model mean'));
    rk.rows.forEach((row) => near(row.prob.reduce((s, p) => s + p, 0), 1, tag + ' probabilities add to 1', 'rank rows add to 1'));
    if (RR.exact) rk.rows.forEach((row, i) => row.prob.forEach((p, r) => near(p, RR.exact[i][r], `${tag} exact ${i},${r}`, 'rank probability (exact, vs R quadrature)')));
    // R's simulation: binomial error sqrt(p (1 - p) / nsim); fixture values are rounded to 6 decimals
    rk.rows.forEach((row, i) => {
      row.prob.forEach((p, r) => { const se = Math.sqrt(Math.max(p * (1 - p), 0) / RR.nsim) + 1e-6, z = Math.abs(p - RR.sim[i][r]) / se; cells++; if (z > 3) beyond3++; if (z > worst) worst = z; assert.ok(z < 5.5, `${tag} rank ${r + 1} of ${N.trts[i]}: exact ${p} vs simulated ${RR.sim[i][r]} (z ${z})`); });
      assert.ok(Math.abs(row.sucra - RR.sucra_sim[i]) < 0.006, `${tag} SUCRA ${row.sucra} vs simulated ${RR.sucra_sim[i]}`);
    });
  }
  // with about 0.27% expected beyond 3 standard errors
  assert.ok(beyond3 / cells < 0.01, `${beyond3} of ${cells} cells beyond 3 SE`);
  console.log(`# rank probabilities vs R simulation: ${cells} cells, ${beyond3} beyond 3 SE, largest z ${worst.toFixed(2)}`);
});

test('multivariate normal ranks agree with R draws (mvtnorm) within simulation error; seeded and repeatable', () => {
  let cells = 0, beyond3 = 0, worst = 0;
  for (const id of IDS) for (const model of MODELS) {
    const N = net(id), RM = N.R['mvn_' + model], tag = `${id} ${model}`, nsim = 50000;
    const fit = E.fit(N.rows, { ref: RM.ref, model: model === 'random' ? 're' : 'fe', method: 'DL' });
    fit.nonref.forEach((t, k) => near(fit.d[k], RM.d[N.trts.indexOf(t) - 1], tag + ' d', 'effects against the reference'));
    fit.nonref.forEach((t, a) => fit.nonref.forEach((u, b) => near(fit.cov[a][b], RM.cov[N.trts.indexOf(t) - 1][N.trts.indexOf(u) - 1], tag + ' cov', 'covariance of the effects', 1e-8)));
    const mv = D.rankogram(N.trts, N.TE[model], N.SE[model], { mode: 'mvn', fit, nsim });
    mv.rows.forEach((row, i) => row.prob.forEach((p, r) => {
      const q = RM.sim[i][r], pp = (p + q) / 2, se = Math.sqrt(Math.max(pp * (1 - pp), 0) * (1 / RM.nsim + 1 / nsim)) + 2e-6, z = Math.abs(p - q) / se;
      cells++; if (z > 3) beyond3++; if (z > worst) worst = z; assert.ok(z < 5.5, `${tag} rank ${r + 1} of ${N.trts[i]}: ${p} vs R ${q} (z ${z})`);
    }));
    if (id === 'generic') assert.deepEqual(D.rankogram(N.trts, N.TE[model], N.SE[model], { mode: 'mvn', fit, nsim }).rows, mv.rows, 'same seed, same result');
  }
  assert.ok(beyond3 / cells < 0.01, `${beyond3} of ${cells} cells beyond 3 SE`);
  console.log(`# multivariate normal ranks vs R: ${cells} cells, ${beyond3} beyond 3 SE, largest z ${worst.toFixed(2)}`);
});

test('comparison-adjusted funnel: centred effects and the three tests equal funnel.netmeta() and metabias()', () => {
  const beggNoise = { cases: 0, differ: 0, unstable: 0 };
  for (const id of IDS) for (const model of MODELS) for (const on of ['alphabetical', 'reverse']) {
    const N = net(id), RF = N.R[`funnel_${model}_${on}`], tag = `${id} ${model} ${on}`;
    const fu = D.funnel(D.prepare(N.rows, N.trts, 0), N.trts, RF.order, model === 'random' ? N.tau2 : 0);
    assert.deepEqual(fu.points.map((p) => [p.study, p.treat1, p.treat2]), RF.studlab.map((s, i) => [s, RF.treat1[i], RF.treat2[i]]), tag + ' comparisons in R order');
    fu.points.forEach((p, i) => { near(p.TE, RF.TE[i], tag + ' TE', 'funnel TE'); near(p.TEdirect, RF.TE_direct[i], tag + ' TE.direct ' + i, 'funnel TE.direct'); near(p.TEadj, RF.TE_adj[i], tag + ' TE.adj', 'funnel TE.adj'); near(p.seTE, RF.seTE[i], tag + ' seTE', 'funnel seTE'); });
    for (const t of ['egger', 'begg', 'thompson']) {
      if (!RF[t]) { assert.equal(fu.tests[t], null, `${tag}: R gives no ${t} test (${fu.testsNote})`); continue; }
      assert.ok(fu.tests[t], `${tag}: page gives no ${t} test (${fu.testsNote})`);
      // Begg, common effect model, with single-study comparisons (centred effect exactly 0): R ranks those by the
      // sign of a rounding error of about 1e-17 in the mean (see funnel() in the module). The page centres at the
      // exact mean 0; it is checked on R's own centred effects, and R's statistic is recorded, not required.
      const exactCentre = !(model === 'random' && N.tau2 > 0);
      if (t === 'begg' && exactCentre && RF.TE_adj.some((v) => v === 0)) {
        const mine = D.begg(RF.TE_adj, RF.seTE, 0);
        near(fu.tests.begg.statistic, mine.statistic, `${tag} begg with exact centre`, 'begg statistic (exact centre, R centred effects)');
        beggNoise.cases++; if (Math.abs(fu.tests.begg.statistic - RF.begg.statistic) > 1e-6) beggNoise.differ++;
        const plus = D.begg(RF.TE_adj, RF.seTE, 1e-17).statistic, minus = D.begg(RF.TE_adj, RF.seTE, -1e-17).statistic;
        assert.ok([plus, minus].some((v) => Math.abs(v - RF.begg.statistic) < 1e-9), `${tag}: R's Begg statistic ${RF.begg.statistic} is one of the two rounding outcomes ${plus}, ${minus}`);
        if (Math.abs(plus - minus) > 1e-6) beggNoise.unstable++;
        continue;
      }
      near(fu.tests[t].statistic, RF[t].statistic, `${tag} ${t} statistic`, t + ' statistic'); near(fu.tests[t].p, RF[t].p, `${tag} ${t} p`, t + ' p-value');
      if (RF[t].df !== null) assert.equal(fu.tests[t].df, RF[t].df);
    }
  }
  console.log(`# Begg with single-study comparisons (common effect): ${beggNoise.cases} cases; R's statistic depends on the sign of rounding noise in ${beggNoise.unstable}; differs from the exact-centre value in ${beggNoise.differ}`);
});

test('refusals, drawings, CSV and R script', () => {
  const rows = rowsOf('Senn2013');
  const r = D.analyse(rows, { model: 'random', contribution: 'randomwalk', rankMode: 'mvn', nsim: 2000, forestSort: 'pscore' });
  assert.equal(r.forest.rows.length, 9); assert.equal(r.contribution.rows.length, 45); assert.equal(r.rank.rows.length, 10);
  for (const svg of [D.forestSvg(r.forest, { exp: true }), D.rankSvg(r.rank), D.funnelSvg(r.funnel)]) assert.ok(!/NaN|undefined|Infinity/.test(svg));
  assert.equal((D.funnelSvg(r.funnel).match(/class="nd-pt"/g) || []).length, 28);
  const csv = D.toCSV(r);
  assert.match(csv, /"contribution","acar:benf","acar:plac"/); assert.match(csv, /"funnel test","egger"/); assert.match(csv, /"rank summary","plac","SUCRA"/);
  const script = D.rScript(rows, { model: 'random', ref: 'plac', contribution: 'randomwalk', order: r.trts, smallValues: 'desirable' });
  assert.match(script, /netcontrib\(nm, method = "randomwalk"\)/); assert.match(script, /funnel\(nm, order = ord, pooled = "random"/); assert.match(script, /reference.group = "plac"/);
  assert.throws(() => D.funnel(D.prepare(rows, r.trts, 0), r.trts, r.trts.slice(1), 0), /must list/);
  assert.throws(() => D.contribution(r.hat, 'x'), /Unknown contribution method/);
  assert.throws(() => D.analyse(rows.slice(0, 3).concat([{ study: 'Z', t1: 'q1', t2: 'q2', est: 0, se: 1 }]), {}), /./);
  const x = D.analyse([{ study: 's1', t1: '<b>A', t2: 'B', est: 0.1, se: 0.2 }, { study: 's2', t1: 'B', t2: 'C', est: 0.2, se: 0.2 }, { study: 's3', t1: '<b>A', t2: 'C', est: 0.1, se: 0.3 }], {});
  assert.ok(!D.forestSvg(x.forest).includes('<b>')); assert.ok(!D.rankSvg(x.rank).includes('<b>'));
});

test.after(() => { for (const [k, s] of Object.entries(stats)) console.log(`# ${k}: n = ${s.n}, max diff = ${s.max.toExponential(2)} (${s.where})`); });
