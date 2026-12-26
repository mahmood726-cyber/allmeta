// bayesian-nma/mcmc-engine.js and mcmc-panel.js: Bayesian network meta-analysis by MCMC, the models of R's gemtc.
// Reference: bayesian-nma/validate/gemtc-reference.json (gemtc-reference.R and normal-exact-reference.R), holding
//   - gemtc 1.1-2's own data sets and the posterior summaries it ships from long JAGS runs,
//   - the log posterior density of gemtc's JAGS model written out in base R at random parameter values,
//   - the exact posterior of the normal random-effects model by quadrature in R.
// Every run here has a fixed seed, so the numbers are the same on every machine; the bounds are statistical
// (differences in units of Monte Carlo standard error) because two samplers never agree digit for digit.
// ALM_SLOW=1 adds the two large networks at gemtc's own run lengths (about two minutes).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const M = require(path.join(root, 'bayesian-nma/mcmc-engine.js'));
const P = require(path.join(root, 'bayesian-nma/mcmc-panel.js'));
const R = JSON.parse(fs.readFileSync(path.join(root, 'bayesian-nma/validate/gemtc-reference.json'), 'utf8'));

const rows = (d) => d ? d.study.map((s, i) => ({ study: s, treatment: d.treatment[i], responders: d.responders && d.responders[i], sampleSize: d.sampleSize && d.sampleSize[i],
  exposure: d.exposure && d.exposure[i], mean: d.mean && d.mean[i], stdErr: d['std.err'] ? d['std.err'][i] : (d['std.dev'] ? d['std.dev'][i] / Math.sqrt(d.sampleSize[i]) : undefined), diff: d.diff ? d.diff[i] : undefined })) : [];
const dataOf = (n) => ({ ab: rows(R.data[n].ab), re: rows(R.data[n].re) });
// gemtc names its basic parameters d.<from>.<to>; read the spanning tree back from those names
function treeOf(n, params) {
  const t = new Set([...(R.data[n].ab ? R.data[n].ab.treatment : []), ...(R.data[n].re ? R.data[n].re.treatment : [])]);
  return params.filter((p) => p !== 'sd.d').map((p) => { const b = p.slice(2); for (let i = 1; i < b.length; i++) if (b[i] === '.' && t.has(b.slice(0, i)) && t.has(b.slice(i + 1))) return [b.slice(0, i), b.slice(i + 1)]; throw new Error('cannot read ' + p); });
}
const five = (c) => [c.q025, c.q25, c.median, c.q75, c.q975];

test('log posterior density equals gemtc\'s JAGS model written out in R, up to one constant per model (72 points, 12 models)', () => {
  const groups = {};
  for (const c of R.logPosterior) {
    const mdl = M.model(dataOf(c.data), { baselinePrior: 'gemtc', likelihood: c.likelihood, linearModel: c.linearModel, omScale: c.om_scale });
    const lp = M.logPosterior(mdl, { beta: c.beta, sd: c.sd, mu: c.mu, delta: c.delta });
    assert.ok(Number.isFinite(lp) && Number.isFinite(c.lp));
    (groups[c.data + ' ' + c.linearModel] = groups[c.data + ' ' + c.linearModel] || []).push(lp - c.lp);
  }
  assert.equal(Object.keys(groups).length, 12);
  let worst = 0;
  for (const [k, v] of Object.entries(groups)) { assert.equal(v.length, 6, k); const spread = Math.max(...v) - Math.min(...v); worst = Math.max(worst, spread); assert.ok(spread < 1e-9, k + ': spread ' + spread); }
  console.log('  log density: largest spread of (page - R) within a model ' + worst.toExponential(2));
});

const GEMTC = [['smoking', 'luades-smoking', 'binom', 'random'], ['thrombolytic', 'luades-thrombolytic', 'binom', 'random'], ['dietfat', 'dietfat.re', 'poisson', 'random'], ['dietfat', 'dietfat.fe', 'poisson', 'fixed'],
  ['parkinson', 'parkinson', 'normal', 'random'], ['parkinson_diff', 'parkinson-diff', 'normal', 'random'], ['parkinson_shared', 'parkinson-shared', 'normal', 'random']];
function againstGemtc(n, sn, lik, lin, opts) {
  const ref = R.summaries[sn], mdl = M.model(dataOf(n), { baselinePrior: 'gemtc', likelihood: lik, linearModel: lin, tree: treeOf(n, ref.params) });
  const res = M.run(mdl, opts), cols = res.basic.concat(res.sd ? [res.sd] : []), out = { z: 0, sd: 0, q: 0, rank: 0, dic: 0, minEss: Infinity, maxRhat: 0 };
  assert.deepEqual(cols.map((c) => c.name), ref.params, sn + ': same parameters as gemtc');
  ref.params.forEach((p, i) => {
    const c = cols[i], st = ref.statistics[i], q = ref.quantiles[i];
    out.z = Math.max(out.z, Math.abs(c.mean - st[0]) / Math.hypot(c.mcse, st[3]));          // st[3]: gemtc's time-series SE
    out.sd = Math.max(out.sd, Math.abs(c.sd / st[1] - 1));
    five(c).forEach((v, k) => { out.q = Math.max(out.q, Math.abs(v - q[k]) / st[1]); });
    out.minEss = Math.min(out.minEss, c.ess); out.maxRhat = Math.max(out.maxRhat, c.rhat);
  });
  ref.ranks.forEach((r, i) => r.forEach((v, j) => { out.rank = Math.max(out.rank, Math.abs(v - res.ranksHigh[mdl.trts.indexOf(ref.rank_names[i])][j])); }));
  if (ref.dic) { [res.dic.Dbar, res.dic.pD, res.dic.DIC].forEach((v, k) => { out.dic = Math.max(out.dic, Math.abs(v - ref.dic[k])); }); assert.equal(res.dic.dataPoints, ref.dic[3]); }
  return out;
}
for (const [n, sn, lik, lin] of GEMTC) {
  test('posterior of ' + sn + ' (' + lik + ', ' + lin + ') agrees with gemtc\'s shipped JAGS summary within Monte Carlo error', () => {
    const o = againstGemtc(n, sn, lik, lin, { nChain: 4, nAdapt: 3000, nIter: 15000, seed: 7 });
    console.log('  ' + sn + ': mean ' + o.z.toFixed(2) + ' SE, SD ' + (100 * o.sd).toFixed(1) + '%, quantiles ' + o.q.toFixed(3) + ' SD, rank probabilities ' + o.rank.toFixed(4) + (R.summaries[sn].dic ? ', DIC terms ' + o.dic.toFixed(3) : '') + '; smallest ESS ' + Math.round(o.minEss) + ', largest R-hat ' + o.maxRhat.toFixed(4));
    assert.ok(o.z < 4.5, 'posterior means: ' + o.z + ' combined Monte Carlo standard errors');
    assert.ok(o.sd < 0.08, 'posterior SDs: ' + o.sd);
    assert.ok(o.q < 0.35, 'quantiles: ' + o.q + ' posterior SDs');
    assert.ok(o.rank < 0.04, 'rank probabilities: ' + o.rank);
    assert.ok(o.dic < 0.5, 'Dbar, pD, DIC: ' + o.dic);
    assert.ok(o.maxRhat < 1.02 && o.minEss > 500, 'convergence: R-hat ' + o.maxRhat + ', ESS ' + o.minEss);
  });
}

test('normal random-effects model: posterior equals the exact answer by quadrature in R (arm data, contrasts, and both mixed)', () => {
  for (const [name, ex] of Object.entries(R.exact)) {
    const mdl = M.model(dataOf(ex.data), { baselinePrior: 'gemtc', likelihood: 'normal', linearModel: 'random', reference: ex.base });
    assert.ok(Math.abs(mdl.omScale - ex.om_scale) < 1e-12, 'om.scale');
    const res = M.run(mdl, { nChain: 4, nAdapt: 3000, nIter: 30000, seed: 11 });
    let z = 0, sd = 0, q = 0, n = 0;
    for (const c of res.relative.concat([res.sd])) {
      const e = c.name === 'sd.d' ? ex.sd : ex.rel[c.name]; assert.ok(e, c.name); n++;
      z = Math.max(z, Math.abs(c.mean - e.mean) / c.mcse); sd = Math.max(sd, Math.abs(c.sd / e.sd - 1)); five(c).forEach((v, k) => { q = Math.max(q, Math.abs(v - e.q[k]) / e.sd); });
    }
    assert.equal(n, 21);
    console.log('  exact ' + name + ': mean ' + z.toFixed(2) + ' MCSE, SD ' + (100 * sd).toFixed(2) + '%, quantiles ' + q.toFixed(3) + ' SD (20 relative effects and sd.d)');
    assert.ok(z < 4.5, name + ' means ' + z); assert.ok(sd < 0.03, name + ' SDs ' + sd); assert.ok(q < 0.12, name + ' quantiles ' + q);
  }
});

test('gemtc\'s own reference summaries sit within their Monte Carlo error of the exact answer too (no fault in gemtc)', () => {
  for (const [name, ex] of Object.entries(R.exact)) {
    const ref = R.summaries[name]; let z = 0;
    ref.params.forEach((p, i) => { const e = p === 'sd.d' ? ex.sd : ex.rel[p]; z = Math.max(z, Math.abs(ref.statistics[i][0] - e.mean) / ref.statistics[i][3]); });
    assert.ok(z < 4.5, name + ': ' + z);
  }
});

test('fixed-effect model on contrasts: posterior is normal in closed form (weighted least squares with the vague prior)', () => {
  const d = dataOf('parkinson_diff'), mdl = M.model(d, { baselinePrior: 'gemtc', likelihood: 'normal', linearModel: 'fixed', reference: 'A' });
  const others = mdl.trts.filter((t) => t !== 'A'), nb = others.length, Pm = others.map(() => new Array(nb).fill(0)), b = new Array(nb).fill(0);
  const inv = (A) => { const n = A.length, X = A.map((r, i) => r.concat(r.map((_, j) => (i === j ? 1 : 0)))); for (let i = 0; i < n; i++) { const p = X[i][i]; for (let j = 0; j < 2 * n; j++) X[i][j] /= p; for (let k = 0; k < n; k++) if (k !== i) { const f = X[k][i]; for (let j = 0; j < 2 * n; j++) X[k][j] -= f * X[i][j]; } } return X.map((r) => r.slice(n)); };
  const by = {}; d.re.forEach((r) => { (by[r.study] = by[r.study] || []).push(r); });
  for (const arms of Object.values(by)) {
    const base = arms.find((a) => a.diff === null), rest = arms.filter((a) => a.diff !== null);
    const S = rest.map((a, i) => rest.map((_, j) => (i === j ? a.stdErr ** 2 : base.stdErr ** 2))), Om = inv(S);
    const Z = rest.map((a) => others.map((t) => (t === a.treatment ? 1 : 0) - (t === base.treatment ? 1 : 0)));
    for (let x = 0; x < nb; x++) for (let i = 0; i < rest.length; i++) for (let j = 0; j < rest.length; j++) { b[x] += Z[i][x] * Om[i][j] * rest[j].diff; for (let y = 0; y < nb; y++) Pm[x][y] += Z[i][x] * Om[i][j] * Z[j][y]; }
  }
  for (let x = 0; x < nb; x++) Pm[x][x] += 1 / mdl.rePriorSd ** 2;
  const V = inv(Pm), mean = V.map((r) => r.reduce((s, v, j) => s + v * b[j], 0));
  const res = M.run(mdl, { nChain: 4, nAdapt: 2000, nIter: 20000, seed: 3 });
  assert.equal(res.sd, null);
  res.basic.forEach((c, i) => {
    assert.equal(c.name, 'd.A.' + others[i]);
    assert.ok(Math.abs(c.mean - mean[i]) < 4.5 * c.mcse, c.name + ' mean ' + c.mean + ' vs ' + mean[i]);
    assert.ok(Math.abs(c.sd / Math.sqrt(V[i][i]) - 1) < 0.02, c.name + ' sd');
    assert.ok(Math.abs(c.q975 - (mean[i] + 1.959963984540054 * Math.sqrt(V[i][i]))) < 0.05 * c.sd, c.name + ' upper limit');
  });
});

test('a seed fixes the run exactly; another seed moves results by about the reported Monte Carlo error', () => {
  const mdl = () => M.model(dataOf('smoking'), { baselinePrior: 'gemtc', likelihood: 'binom', linearModel: 'random' });
  const a = M.run(mdl(), { nChain: 2, nAdapt: 1000, nIter: 4000, seed: 5 }), b = M.run(mdl(), { nChain: 2, nAdapt: 1000, nIter: 4000, seed: 5 }), c = M.run(mdl(), { nChain: 2, nAdapt: 1000, nIter: 4000, seed: 6 });
  assert.deepEqual(a.basic.map((x) => [x.mean, x.sd, x.q025, x.ess]), b.basic.map((x) => [x.mean, x.sd, x.q025, x.ess]));
  assert.equal(a.sd.mean, b.sd.mean); assert.equal(a.dic.DIC, b.dic.DIC);
  a.basic.forEach((x, i) => { const y = c.basic[i]; assert.notEqual(x.mean, y.mean); assert.ok(Math.abs(x.mean - y.mean) < 5 * Math.hypot(x.mcse, y.mcse)); });
  // start/advance in small slices (what the page does) gives the same numbers as one synchronous run
  const r = M.start(mdl(), { nChain: 2, nAdapt: 1000, nIter: 4000, seed: 5 }); let guard = 0; while (!M.advance(r, 137)) { assert.ok(++guard < 1e5); assert.ok(r.done > 0 && r.done <= r.total); }
  assert.equal(M.summarise(r).basic[0].mean, a.basic[0].mean);
});

test('ranking: SUCRA and rank probabilities are consistent, and the two directions mirror each other', () => {
  const res = M.run(M.model(dataOf('smoking'), { baselinePrior: 'gemtc', likelihood: 'binom', linearModel: 'random' }), { nChain: 2, nAdapt: 1000, nIter: 4000, seed: 5 });
  const hi = M.ranking(res, 'high'), lo = M.ranking(res, 'low'), T = hi.length;
  hi.forEach((r, i) => { assert.ok(Math.abs(r.probs.reduce((s, v) => s + v, 0) - 1) < 1e-12); assert.ok(Math.abs(r.sucra + lo[i].sucra - 1) < 1e-12); assert.deepEqual(lo[i].probs, r.probs.slice().reverse()); });
  for (let k = 0; k < T; k++) assert.ok(Math.abs(hi.reduce((s, r) => s + r.probs[k], 0) - 1) < 1e-12);
  assert.ok(Math.abs(hi.reduce((s, r) => s + r.sucra, 0) - T / 2) < 1e-12);
  assert.equal(hi.slice().sort((x, y) => y.sucra - x.sucra)[0].treatment, 'D');
});

test('the engine refuses what gemtc refuses, with the reason', () => {
  const ab = (rws) => ({ ab: rws.map(([study, treatment, responders, sampleSize]) => ({ study, treatment, responders, sampleSize })), re: [] });
  assert.throws(() => M.model(ab([['1', 'A', 1, 10], ['1', 'B', 2, 10], ['2', 'C', 1, 10], ['2', 'D', 2, 10]]), {}), /not connected.*2 separate parts/);
  assert.throws(() => M.model(ab([['1', 'A', 1, 10]]), {}), /at least two treatments/);
  assert.throws(() => M.model(ab([['1', 'A', 1, 10], ['1', 'B', 12, 10]]), {}), /between 0 and the sample size/);
  assert.throws(() => M.model(ab([['1', 'A', 1, 10], ['1', 'B', 1, 10], ['2', 'A', 3, 30], ['2', 'B', 3, 30]]), {}), /no difference between any two arms/);
  assert.throws(() => M.model({ ab: [], re: [{ study: '1', treatment: 'A', diff: null, stdErr: null }, { study: '1', treatment: 'B', diff: 1, stdErr: 0.2 }, { study: '1', treatment: 'C', diff: 1, stdErr: 0.2 }] }, { baselinePrior: 'gemtc', likelihood: 'normal' }), /multi-arm study needs the standard error of its baseline arm/);
});

test('panel: reading the data box, line by line', () => {
  for (const [k, ex] of Object.entries(P.EXAMPLES)) { const p = P.parse(ex.text, ex.kind); assert.deepEqual(p.errors, [], k); assert.ok(p.rows.length >= 15, k); }
  // the examples are gemtc's data, printed from R
  const sm = P.parse(P.EXAMPLES.smoking.text, 'binom'), g = R.data.smoking.ab;
  assert.deepEqual(sm.rows.map((r) => [r.study, r.treatment, r.responders, r.sampleSize]), g.study.map((s, i) => [s, g.treatment[i], g.responders[i], g.sampleSize[i]]));
  const pk = P.parse(P.EXAMPLES.parkinson.text, 'normal'), gp = R.data.parkinson.ab;
  pk.rows.forEach((r, i) => assert.ok(Math.abs(r.stdErr - gp['std.dev'][i] / Math.sqrt(gp.sampleSize[i])) < 1e-15));
  const bad = P.parse('study, treatment, responders, sampleSize\ns1, A, 3, 10\ns1, B, 12, 10\ns1, C, x, 10\ns2, A, 1.5, 10\ns2, A, 1, 10\ns3, B, 2, 10\n\n# note\ns4, A\n', 'binom');
  assert.equal(bad.rows.length, 3);
  assert.match(bad.errors[4], /^Study s3 has one arm only/);   // s1 and s2 lost arms to refused lines and are not reported twice
  assert.deepEqual(bad.errors.map((e) => e.slice(0, 7)), ['Line 3:', 'Line 4:', 'Line 5:', 'Line 10', 'Study s']);
  const c = P.parse('1, A, NA, 0.5\n1, B, -1, 0.6\n1, C, -2, 0.7\n2, A, NA, NA\n2, B, 0.3, 0.2\n3, A, NA, NA\n3, B, 0.3, 0.2\n3, C, 0.1, 0.2\n4, A, 1, 0.1\n4, B, 2, 0.1', 'contrast');
  assert.equal(c.errors.length, 2); assert.match(c.errors[0], /Study 3 has 3 arms, so the standard error of its baseline arm is needed/); assert.match(c.errors[1], /Study 4: exactly one arm.*found 0/);
  assert.equal(P.parse('a; b; 1; 0.1; \na; c; 2; 3; 9', 'normal').rows[1].stdErr, 1);
  assert.throws(() => P.settings({ nIter: 50 }), /Iterations must be a whole number from 200/);
  assert.throws(() => P.settings({ nIter: 1000, thin: 20 }), /Fewer than 100 draws/);
  assert.throws(() => P.buildModel(P.parse(P.EXAMPLES.smoking.text, 'binom'), { reference: 'Z' }), /Reference treatment Z is not in the data/);
});

test('panel: report, CSV and R code; the page\'s contrasts as two-arm studies give the weighted least squares answer', () => {
  const rep = P.analyse(P.EXAMPLES.dietfat.text, 'poisson', { nChain: 2, nAdapt: 1000, nIter: 4000, seed: 2, direction: 'low', reference: 'control' });
  assert.equal(rep.reference, 'control'); assert.equal(rep.vsRef.length, 1); assert.equal(rep.vsRef[0].name, 'd.control.diet'); assert.equal(rep.nStudies, 10);
  assert.deepEqual(rep.warnings, []);
  const csv = P.toCSV(rep).split('\n');
  assert.equal(csv[0], 'section,name,mean,sd,q2.5,q25,median,q75,q97.5,mcse,ess,rhat');
  assert.ok(csv[1].startsWith('relative effect (log rate ratio; d.X.Y = Y against X),d.control.diet,' + rep.vsRef[0].mean + ','));
  assert.ok(csv.some((l) => l.startsWith('heterogeneity,sd.d,' + rep.sd.mean)));
  assert.ok(csv.some((l) => l.startsWith('ranking,diet,' + rep.ranking[1].sucra)));
  assert.ok(csv.some((l) => l === ['model fit', rep.dic.Dbar, rep.dic.pD, rep.dic.DIC, 20].join(',')));
  const short = P.analyse(P.EXAMPLES.smoking.text, 'binom', { nChain: 1, nAdapt: 100, nIter: 200, seed: 2 });
  assert.ok(short.warnings.some((w) => /One chain only/.test(w))); assert.ok(short.warnings.some((w) => /effective sample size/.test(w)));
  const code = P.rScript(P.parse(P.EXAMPLES.parkinson_diff.text, 'contrast'), { linearModel: 'fixed', direction: 'low', reference: 'D', nIter: 1000 });
  assert.match(code, /mtc\.network\(data\.re = dat\)/); assert.match(code, /likelihood = "normal", link = "identity", linearModel = "fixed", n\.chain = 4/);
  assert.match(code, /diff = c\(NA, -0\.31, NA, -1\.7,/); assert.match(code, /n\.adapt = 5000, n\.iter = 1000, thin = 1/); assert.match(code, /t1 = "D"/); assert.match(code, /preferredDirection = -1/);
  assert.match(P.rScript(P.parse('1, a b, 1, 10\n1, c, 2, 10', 'binom'), {}), /rename: a b/);
  // contrasts "A, B, effect, SE" (A against B), common effect: closed form by hand for a two-treatment network
  // a line that cannot be read is refused by line number (it used to be skipped: nma-pkg-bugs-b-bnma-copy-contrasts.test.mjs)
  assert.throws(() => P.fromPageContrasts('A, B, -0.30, 0.10\nA, B, -0.10, 0.20\nnot a line\nB, A, 0.5, 0.25'), /line 3/);
  const text = P.fromPageContrasts('A, B, -0.30, 0.10\nA, B, -0.10, 0.20\nB, A, 0.5, 0.25');
  assert.equal(text.split('\n').length, 6);
  const fe = P.analyse(text, 'contrast', { linearModel: 'fixed', reference: 'B', nChain: 4, nAdapt: 1000, nIter: 20000, seed: 4 });
  const w = [100, 25, 16], y = [-0.30, -0.10, -0.5], prec = w.reduce((s, v) => s + v, 0) + 1 / fe.priorSd ** 2, m = w.reduce((s, v, i) => s + v * y[i], 0) / prec;
  const cAB = fe.vsRef[0]; assert.equal(cAB.name, 'd.B.A');
  assert.ok(Math.abs(cAB.mean - m) < 4.5 * cAB.mcse, cAB.mean + ' vs ' + m); assert.ok(Math.abs(cAB.sd * Math.sqrt(prec) - 1) < 0.02);
});

test('large networks at gemtc\'s own run lengths (ALM_SLOW=1): thrombolytic and the 12-treatment depression network', { skip: !process.env.ALM_SLOW }, () => {
  for (const [n, sn] of [['thrombolytic', 'luades-thrombolytic'], ['depression', 'cipriani-efficacy']]) {
    const ref = R.summaries[sn], o = againstGemtc(n, sn, 'binom', 'random', { nChain: 4, nAdapt: 5000, nIter: ref.end - ref.start + ref.thin, thin: ref.thin, seed: 1 });
    console.log('  ' + sn + ': mean ' + o.z.toFixed(2) + ' SE, SD ' + (100 * o.sd).toFixed(1) + '%, quantiles ' + o.q.toFixed(3) + ' SD, rank probabilities ' + o.rank.toFixed(4) + '; smallest ESS ' + Math.round(o.minEss) + ', largest R-hat ' + o.maxRhat.toFixed(4));
    assert.ok(o.z < 4.5 && o.sd < 0.08 && o.q < 0.35 && o.rank < 0.04 && o.maxRhat < 1.02);
  }
});
