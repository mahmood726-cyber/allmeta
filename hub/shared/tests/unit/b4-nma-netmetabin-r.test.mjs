// nma/netmetabin-panel.js against netmeta 3.4-0 netmetabin(method = "MH" | "NCH"), with and without the pooled
// continuity correction (nma/validate/netmetabin-reference.R -> netmetabin-reference.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const NB = require(path.join(root, 'nma/netmetabin-panel.js'));
const fx = JSON.parse(fs.readFileSync(path.join(root, 'nma/validate/netmetabin-reference.json'), 'utf8'));
const armsOf = (s) => s.data.study.map((st, i) => ({ study: st, treat: s.data.treat[i], event: s.data.event[i], n: s.data.n[i] }));
const cases = fx.sets.flatMap((s) => Object.entries(s.fits).map(([key, R]) => ({ id: s.id, key, R, method: key.split('_')[0], cc: key.endsWith('_cc'), arms: armsOf(s) })));
const fitOf = (c) => NB.fit(c.arms, { method: c.method, ccPooled: c.cc });
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
// R ran and returned numbers (not an error, not NaN)
const usable = (c) => !c.R.error && c.R.TE.every((row, i) => row.every((v, j) => i === j || v !== null));
function tally() {
  const m = {};
  return { rec(name, r, page, where, rel = true) {
    const o = m[name] = m[name] || { n: 0, d: 0, w: '' };
    if (r === null || r === undefined) { assert.ok(!isNum(page), `${name} ${where}: R has NA, page ${page}`); return; }
    assert.ok(isNum(page), `${name} ${where}: page has no number, R ${r}`);
    const d = Math.abs(r - page) / (rel ? Math.max(1, Math.abs(r)) : 1); o.n++; if (!(d <= o.d)) { o.d = d; o.w = where; }
  }, print(t) { for (const [k, v] of Object.entries(m)) t.diagnostic(`${k}: n = ${v.n}, max diff = ${v.d.toExponential(2)} (${v.w})`); }, m };
}

test('the fixture is the output of the committed R script', () => {
  assert.equal(fx.generator, 'nma/validate/netmetabin-reference.R');
  assert.match(fx.versions.netmeta, /^3\.4[.-]0$/);
  assert.ok(fx.sets.length >= 27, 'data sets');
  assert.equal(cases.length, fx.sets.length * 4);
  for (const id of ['Dong2013', 'Gurusamy2011', 'Dogliotti2014', 'Baker2009', 'Woods2010', 'smokingcessation', 'Linde2015_resp', 'edge_four_arm']) assert.ok(fx.sets.some((s) => s.id === id), id);
  assert.ok(fs.existsSync(path.join(root, 'nma/validate/netmetabin-reference.R')));
  assert.ok(cases.filter(usable).length >= 90, 'usable R fits: ' + cases.filter(usable).length);
});

test('the same studies, arms and designs are kept as in R, and the same treatments stay in the network', () => {
  let n = 0;
  for (const c of cases) {
    if (c.R.error) continue;
    const r = fitOf(c), where = c.id + ' ' + c.key;
    assert.deepEqual(r.prep.trts, c.R.trts, where + ' treatments');
    assert.equal(r.prep.k, c.R.k, where + ' studies'); assert.equal(r.prep.designs.length, c.R.d, where + ' designs');
    const mine = r.prep.designs.flatMap((d) => d.studies.flatMap((s) => s.arms.map((a) => [d.design, s.study, a.treat, a.event, a.n].join('|')))).sort();
    const theirs = c.R.kept_study.map((s, i) => [c.R.kept_design[i], s, c.R.kept_treat[i], c.R.kept_event[i], c.R.kept_n[i]].join('|')).sort();
    assert.deepEqual(mine, theirs, where + ' kept arms');
    // R's warnings name what was dropped; the page lists the same things
    const w = c.R.warnings.join(' ');
    assert.equal(/without any events excluded|Studies without any events/.test(w), r.excluded.studiesNoEvents.length > 0, where + ' studies without events');
    assert.equal(/Treatment arms? .*without events in/.test(w) || /with all events in/.test(w), r.excluded.arms.length > 0, where + ' arms dropped');
    assert.equal(/single treatment arm excluded/.test(w), r.excluded.designsSingle.length > 0, where + ' single-arm designs');
    n++;
  }
  assert.ok(n >= 100, 'compared ' + n);
});

test('Mantel-Haenszel: network log odds ratios, standard errors, intervals, p-values and Q equal netmetabin', (t) => {
  const T = tally(); let n = 0;
  for (const c of cases.filter((x) => x.method === 'MH' && usable(x))) {
    const r = fitOf(c), where = c.id + ' ' + c.key; assert.ok(r.ok, where + ': ' + r.reason);
    const k = r.trts.length;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) if (i !== j) {
      T.rec('TE', c.R.TE[i][j], r.TE[i][j], where); T.rec('seTE', c.R.seTE[i][j], r.seTE[i][j], where);
      T.rec('lower', c.R.lower[i][j], r.lower[i][j], where); T.rec('upper', c.R.upper[i][j], r.upper[i][j], where); T.rec('p', c.R.pval[i][j], r.p[i][j], where, false);
    }
    T.rec('Q', c.R.Q, r.Q, where); assert.equal(r.df, c.R.df, where + ' df');
    if (c.R.df > 0) T.rec('p of Q', c.R.pQ, r.pQ, where, false);
    n++;
  }
  T.print(t); t.diagnostic('Mantel-Haenszel fits compared: ' + n);
  assert.ok(n >= 48);
  for (const [k, v] of Object.entries(T.m)) assert.ok(v.d < (k === 'lower' || k === 'upper' ? 5e-9 : 1e-10), `${k} ${v.d} ${v.w}`); // the interval uses qnorm(0.975) to 16 digits; meta's is the same
});

test('Mantel-Haenszel: direct estimates, heterogeneity of each comparison, direct share and indirect estimates equal netmetabin', (t) => {
  const T = tally(); let n = 0, above1 = 0;
  for (const c of cases.filter((x) => x.method === 'MH' && usable(x))) {
    const r = fitOf(c);
    for (const p of r.comparisons) {
      const where = `${c.id} ${c.key} ${p.t1}:${p.t2}`, i = p.i, j = p.j;
      T.rec('direct TE', c.R.TE_direct[i][j], p.TEdirect, where); T.rec('direct se', c.R.seTE_direct[i][j], p.seDirect, where);
      if (c.R.TE_direct[i][j] !== null) { T.rec('direct Q', c.R.Q_direct[i][j], p.Qdirect, where); T.rec('direct tau2', c.R.tau2_direct[i][j], p.tau2direct, where); T.rec('direct I2', c.R.I2_direct[i][j], p.I2direct, where); }
      T.rec('direct share', c.R.P[i][j], p.prop, where);
      T.rec('indirect TE', c.R.TE_indirect[i][j], p.TEindirect, where); T.rec('indirect se', c.R.seTE_indirect[i][j], p.seIndirect, where);
      if (p.prop > 1) above1++;
      n++;
    }
  }
  T.print(t); t.diagnostic(`comparisons: ${n}; direct share above 1 (R prints NA for the indirect estimate, the page says why): ${above1}`);
  for (const [k, v] of Object.entries(T.m)) assert.ok(v.d < 1e-9, `${k} ${v.d} ${v.w}`);
});

test('networks of two-arm designs: the page equals an independent route (Mantel-Haenszel per design, then netmeta), also where netmetabin returns NaN', (t) => {
  const T = tally(); let n = 0, rNaN = 0;
  for (const c of cases.filter((x) => x.method === 'MH' && !x.R.error && x.R.two_arm_route)) {
    const r = fitOf(c), where = c.id + ' ' + c.key; assert.ok(r.ok, where + ': ' + r.reason);
    const k = r.trts.length;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) if (i !== j) { T.rec('TE', c.R.two_arm_route.TE[i][j], r.TE[i][j], where); T.rec('seTE', c.R.two_arm_route.seTE[i][j], r.seTE[i][j], where); }
    T.rec('Q', c.R.two_arm_route.Q, r.Q, where);
    if (!usable(c)) rNaN++;
    n++;
  }
  T.print(t); t.diagnostic(`two-arm networks: ${n}; of these netmetabin returned NaN in ${rNaN}`);
  assert.ok(n >= 10);
  for (const [k, v] of Object.entries(T.m)) assert.ok(v.d < 1e-9, `${k} ${v.d} ${v.w}`);
  // the defect: when every study of a design has either no event or only events on one arm, netmetabin divides 0 by 0
  // in a term that does not enter the estimate, and returns NaN for the whole network
  const bad = cases.filter((x) => x.id === 'edge_c_diag_zero' && x.method === 'MH');
  assert.equal(bad.length, 2);
  for (const c of bad) { assert.ok(!usable(c) && !c.R.error, 'R gives NaN'); assert.ok(c.R.two_arm_route, 'independent route available'); assert.ok(fitOf(c).ok); }
  assert.ok(rNaN >= 2);
});

test('non-central hypergeometric: the page is at the exact maximum; netmetabin (optim with a finite-difference Hessian) is close to it and never above it', (t) => {
  const T = tally(); let n = 0, worstGradR = 0, worstGradPage = 0, llGain = 0;
  for (const c of cases.filter((x) => x.method === 'NCH' && usable(x))) {
    const r = fitOf(c), where = c.id + ' ' + c.key; assert.ok(r.ok, where + ': ' + r.reason);
    const ex = c.R.exact; assert.ok(ex && !ex.error, where + ' exact reference');
    const k = r.trts.length;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) if (i !== j) {
      T.rec('TE vs exact R', ex.TE[i][j], r.TE[i][j], where); T.rec('se vs exact R', ex.seTE[i][j], r.seTE[i][j], where);
      T.rec('TE vs netmetabin', c.R.TE[i][j], r.TE[i][j], where, false); T.rec('se vs netmetabin', c.R.seTE[i][j], r.seTE[i][j], where, false);
    }
    T.rec('log-likelihood vs exact R', ex.loglik, r.loglik, where);
    assert.ok(ex.loglik >= ex.loglik_netmeta - 1e-9 * Math.abs(ex.loglik), where + ': netmetabin above the exact maximum?');
    assert.ok(r.loglik >= ex.loglik_netmeta - 1e-9 * Math.abs(ex.loglik), where + ': page below netmetabin');
    llGain = Math.max(llGain, ex.loglik - ex.loglik_netmeta); worstGradR = Math.max(worstGradR, ex.grad_netmeta); worstGradPage = Math.max(worstGradPage, r.grad);
    assert.equal(c.R.Q, null); assert.ok(Number.isNaN(r.Q));
    n++;
  }
  T.print(t);
  t.diagnostic(`NCH fits: ${n}; largest gradient of the log-likelihood at netmetabin's solution ${worstGradR.toExponential(2)}, at the page's ${worstGradPage.toExponential(2)}; largest log-likelihood gain over netmetabin ${llGain.toExponential(2)}`);
  assert.ok(n >= 48);
  assert.ok(T.m['TE vs exact R'].d < 1e-8 && T.m['se vs exact R'].d < 1e-8 && T.m['log-likelihood vs exact R'].d < 1e-10, JSON.stringify(T.m));
  // netmetabin stops short of the maximum: up to 6e-3 on a log odds ratio (Baker2009), gradient up to 0.7
  assert.ok(T.m['TE vs netmetabin'].d < 2e-2 && T.m['se vs netmetabin'].d < 2e-3, JSON.stringify(T.m));
  assert.ok(T.m['TE vs netmetabin'].d > 1e-3, 'netmetabin has become exact; update the note on the page');
  assert.ok(worstGradPage < 1e-6 && worstGradR > 1e-2);
});

test('where R stops with a matrix error because the network fell apart, the page gives the reason', () => {
  const split = cases.filter((x) => x.id === 'edge_network_splits');
  for (const c of split) {
    const r = fitOf(c);
    if (c.cc) { assert.ok(!c.R.error && r.ok, 'with the pooled correction both run'); continue; }
    assert.match(c.R.error[0], /singular/); assert.equal(r.ok, false);
    assert.match(r.reason, /falls into 2 separate parts/); assert.deepEqual(r.excluded.arms.map((a) => a.treat + '@' + a.design), ['B@B:C']); assert.deepEqual(r.excluded.designsSingle, ['B:C']);
  }
  // thinned Gurusamy data: nothing is left after R's exclusions; R fails with "replacement has 1 row, data has 0"
  const empty = cases.filter((x) => x.id === 'Gurusamy2011_div15'); assert.equal(empty.length, 4);
  for (const c of empty) { assert.match(c.R.error[0], /replacement has 1 row/); assert.match(fitOf(c).reason, /nothing is left to analyse/); }
  // every other R error, if any, is a refusal on the page as well
  for (const c of cases.filter((x) => x.R.error && x.id !== 'edge_network_splits')) assert.equal(fitOf(c).ok, false, c.id + ' ' + c.key + ': ' + c.R.error[0]);
  // a treatment whose only arms have no events leaves the network, in R and on the page
  const leave = fitOf(cases.find((x) => x.id === 'edge_treatment_leaves' && x.key === 'MH_nocc'));
  assert.deepEqual(leave.trts, ['A', 'B']); assert.deepEqual(leave.excluded.treatments, ['C']);
});

test('input checks, CSV and R code', () => {
  const p = NB.parse('study, treatment, events, total\n# comment\ns1, A, 1, 10\ns1, B, 2, 10\n\ns2; A; 0; 5\ns2; B; 6; 5\ns3, A, 1.5, 10\ns3, A, 1, 10\ns4, C, x, 3\ns5, A, 1, 9\ns1, A, 2, 10\nshort, A');
  assert.equal(p.arms.length, 5);
  // five bad lines and one study with a single arm; studies whose other arm is on a bad line are not reported twice
  assert.equal(p.errors.length, 6, JSON.stringify(p.errors));
  assert.match(p.errors.join(' '), /Line 7: events and total must be whole numbers/); assert.match(p.errors.join(' '), /Line 8: events and total must be whole numbers/); assert.match(p.errors.join(' '), /Line 10: events and total must be numbers/);
  assert.ok(!/Study s[234] has one arm/.test(p.errors.join(' ')));
  assert.match(p.errors.join(' '), /Line 12: study s1 already has an arm for A/); assert.match(p.errors.join(' '), /Line 13: needs study, treatment, events, total/); assert.match(p.errors.join(' '), /Study s5 has one arm only/);
  for (const ex of Object.values(NB.EXAMPLES)) { const q = NB.parse(ex.text); assert.equal(q.errors.length, 0); assert.ok(q.arms.length > 20); }
  // the first example is the netmeta data set, as printed by R
  const dong = fx.sets.find((s) => s.id === 'Dong2013'), q = NB.parse(NB.EXAMPLES.Dong2013.text);
  assert.deepEqual(q.arms.map((a) => [a.study, a.treat, a.event, a.n]), armsOf(dong).map((a) => [a.study, a.treat, a.event, a.n]));
  const arms = [['=1', '+A', 2, 30], ['=1', 'B', 4, 30], ['2', '+A', 3, 40], ['2', 'B', 5, 41], ['3', 'B', 1, 20], ['3', '@C"x', 4, 22], ['4', '+A', 0, 10], ['4', 'B', 0, 10]].map(([study, treat, event, n]) => ({ study, treat, event, n }));
  const r = NB.fit(arms, { method: 'MH' }); assert.ok(r.ok);
  const csv = NB.toCSV(r, '+A');
  assert.match(csv, /^section,treatment_1,treatment_2,log_odds_ratio/);
  assert.ok(csv.includes('"\'+A"') && csv.includes('"\'@C""x"') && csv.includes('"study 4"'), csv);
  assert.ok(!/(^|,)"[=+\-@]/m.test(csv), 'no cell starts with a formula character');
  const code = NB.rScript(arms, { method: 'NCH', ccPooled: true, reference: '@C"x' });
  assert.match(code, /netmetabin\(p, method = "NCH", cc\.pooled = TRUE, reference\.group = "@C\\"x"\)/);
  assert.match(NB.rScript(arms, {}), /method = "MH", cc\.pooled = FALSE\)/);
});

test('the page loads the panel after the shared tail helper and gives it a place', () => {
  const html = fs.readFileSync(path.join(root, 'nma/index.html'), 'utf8');
  const a = html.indexOf('<script src="../shared/upper-tail.js"></script>'), b = html.indexOf('<script src="netmetabin-panel.js"></script>');
  assert.ok(a > 0 && b > a);
  assert.equal(html.split('id="alm-netbin"').length, 2);
});
