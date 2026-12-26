// [B4] nma-inconsistency: REML and ML tau2. The page offered fixed-effect, DerSimonian-Laird and
// Paule-Mandel only, while netmeta (method.tau = "REML"/"ML") and metafor rma.mv estimate the network's
// shared tau2 by (restricted) maximum likelihood, and REML is the metafor default. Before this change
// selecting REML or ML had no effect: estimateTau2() returned 0 (a fixed-effect analysis labelled as
// random-effects). Runs the page's own engine in node:vm (nma-inconsistency/tests/numerics-harness.mjs).
//  (1) every network of the validation corpus and 40 simulated networks (with three- and four-arm
//      studies): tau2 matches metafor rma.mv with the exact within-study covariance
//      (1e-4 relative: metafor's optimiser stops short on flat likelihoods), metafor's own (restricted)
//      log-likelihood at the page's tau2 is not below its value at metafor's tau2, and node-splits and the
//      global design-by-treatment test match netsplit() and decomp.design() at the page's tau2 (1e-6)
//      (tests/fixtures/b4-nma-inconsistency-reml-gen.mjs -> -reml-reference.json);
//  (2) with two-arm studies only, tau2 matches netmeta(method.tau = "REML"/"ML") itself (1e-6 relative);
//      with multi-arm studies netmeta 3.x drops their sampling covariance from this step and differs;
//  (3) tau2, splits and the global test are unit-free (effects and SEs x1e-6 to x1e6);
//  (1b) two nearly tied maxima (boundary and interior): the higher one is returned;
//  (4) the model menu offers REML and ML, and the exported self-verifying R script checks them: splits
//      and the global test at the page's tau2, tau2 itself by metafor's likelihood.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { harness } from '../../../../nma-inconsistency/tests/numerics-harness.mjs';

const root = new URL('../../../../', import.meta.url);
const ref = JSON.parse(readFileSync(new URL('tests/fixtures/b4-nma-inconsistency-reml-reference.json', root), 'utf8'));
const TOL = 1e-6;

// Quoted CSV, as the validation corpus (study labels can contain commas).
const csv = (rows, s = 1) => rows.map(r => [r.A, r.B, r.te * s, r.se * s, r.study].map(x => '"' + String(x).replace(/"/g, '""') + '"').join(',')).join('\n');
function load(rows, model, s = 1) {
  const { c, elements } = harness();
  elements.get('f-model').value = model;
  c.__almIncoLoad(csv(rows, s));
  return { c, r: c._almLastInco() };
}
const unit2 = rows => rows.reduce((a, r) => a + r.se * r.se, 0) / rows.length;
const near = (a, b, tol, floor, what) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(Math.abs(b), floor),
  `${what}: page ${a}, R ${b} (difference ${a - b})`);
const nearP = (a, b, what) => assert.ok(Number.isFinite(a) && Math.abs(a - b) <= 1e-7, `${what}: page ${a}, R ${b}`);

const cases = ref.cases.filter(c => !c.error);
test('reference: every network and method has an R fit, both multi-arm and two-arm networks, tau2 > 0 and = 0', () => {
  assert.equal(ref.cases.length, 2 * Object.keys(ref.networks).length);
  assert.deepEqual(ref.cases.filter(c => c.error).map(c => `${c.name} ${c.method}: ${c.error}`), []);
  assert.ok(cases.some(c => c.multi) && cases.some(c => !c.multi));
  const u2 = c => unit2(ref.networks[c.name]);
  assert.ok(cases.filter(c => c.tau2 > 1e-6 * u2(c)).length >= 40 && cases.some(c => c.tau2 < 1e-8 * u2(c)), 'positive and boundary (zero) tau2 both covered');
});

for (const R of cases) {
  test(`(1) ${R.name} ${R.method}: tau2, node-splits and global test match R`, () => {
    const rows = ref.networks[R.name], u2 = unit2(rows), w = `${R.name} ${R.method}`;
    const { r } = load(rows, R.method);
    assert.ok(r, `${w}: page refused`);
    // metafor's nlminb stops within ~1e-5 relative of the maximum on flat likelihoods (netmeta's own
    // REML/ML agrees with the page there: see (2)); the page's tau2 must be at least as likely.
    // ... unless the page found a strictly more likely (higher local) maximum than metafor.
    near(R.app, r.tau2, 1e-12, u2 * 1e-12, `${w} the reference evaluated the current page tau2`);
    const llTol = 1e-9 * Math.max(1, Math.abs(R.ll_R));
    if (R.ll_R !== null) {
      assert.ok(R.ll_app >= R.ll_R - llTol, `${w}: metafor logLik at the page tau2 ${R.ll_app} < at metafor's ${R.ll_R}`);
      if (!(R.ll_app > R.ll_R + llTol)) near(r.tau2, R.tau2, 1e-4, u2 * 1e-3, `${w} tau2`);
    } else near(r.tau2, R.tau2, 1e-4, u2 * 1e-3, `${w} tau2`);
    near(R.tau2_fit, R.tau2, 1e-12, u2 * 1e-12, `${w}: the exported script fit() uses lik_tau2`);
    near(R.tau2_at_app, r.tau2, 1e-12, u2 * 1e-12, `${w}: splits and global test below are R's at the page tau2`);
    const unit = Math.sqrt(u2);
    near(r.dbt.Q, R.global.Q, TOL, 1, `${w} global Q`); assert.equal(r.dbt.df, R.global.df, `${w} global df`);
    if (R.global.p === null) assert.equal(r.dbt.p, null, `${w} global p`); else nearP(r.dbt.p, R.global.p, `${w} global p`);
    const names = Object.keys(R.splits || {}).sort();
    assert.deepEqual(Array.from(r.nodeSplit, x => x.comparison).sort(), names, `${w} node-split comparisons`);
    for (const n of names) {
      const x = R.splits[n], p = r.nodeSplit.find(y => y.comparison === n), ww = `${w} ${n}`;
      near(p.direct.mean, x.direct, TOL, unit, ww + ' direct'); near(p.direct.se, x['direct.se'], TOL, unit, ww + ' direct SE');
      near(p.indirect.mean, x.indirect, TOL, unit, ww + ' indirect'); near(p.indirect.se, x['indirect.se'], TOL, unit, ww + ' indirect SE');
      near(p.diff, x.diff, TOL, unit, ww + ' difference'); near(p.seDiff, x['diff.se'], TOL, unit, ww + ' difference SE');
      near(p.z, x.z, TOL, 1, ww + ' z'); nearP(p.p, x.p, ww + ' p');
    }
  });
}

test('(1b) two nearly tied likelihood maxima: the page takes the higher interior one, as metafor and netmeta', () => {
  // Codex review of #895: effects 0, 0, 0.899 with SEs 0.03, 0.03, 0.3. REML has a boundary maximum at 0 and a
  // slightly higher one at 0.169 that an 80-point likelihood scan stepped over (the page returned 0).
  const R = cases.find(c => c.name === 'bimodal' && c.method === 'REML'), rows = ref.networks.bimodal;
  const { r } = load(rows, 'REML');
  assert.ok(Math.abs(r.tau2 - 0.169) < 1e-3, `page REML tau2 ${r.tau2}`);
  near(r.tau2, R.tau2_netmeta, 1e-6, 0, 'bimodal REML vs netmeta');
  near(r.tau2, R.tau2, 1e-4, 0, 'bimodal REML vs metafor');
  // The likelihood check is not vacuous: rma.mv honours the fixed tau2 (logLik at 0 is lower).
  assert.ok(R.ll_zero < R.ll_app - 1e-3, `logLik at 0 ${R.ll_zero} versus at the page tau2 ${R.ll_app}`);
});

test('(2) two-arm networks: tau2 equals netmeta(method.tau = "REML"/"ML")', () => {
  const two = cases.filter(c => !c.multi && c.tau2_netmeta !== null);
  assert.ok(two.length >= 30, `two-arm cases with a netmeta fit: ${two.length}`);
  for (const R of two) {
    const rows = ref.networks[R.name], { r } = load(rows, R.method);
    near(r.tau2, R.tau2_netmeta, 1e-6, unit2(rows), `${R.name} ${R.method} vs netmeta`);
  }
});

test('(2b) multi-arm networks: netmeta 3.x REML/ML (sampling covariance left out) differs from the exact likelihood', () => {
  const differ = cases.filter(c => c.multi && c.tau2_netmeta !== null && Math.abs(c.tau2_netmeta - c.tau2) > 1e-4 * Math.max(c.tau2, unit2(ref.networks[c.name])));
  assert.ok(differ.length > 0, 'at least one multi-arm network where netmeta differs (documents why rma.mv is the reference)');
});

test('(1c) the logLik reference is evaluated at the fixed tau2: it differs from metafor\'s where the two tau2 differ', () => {
  const differ = cases.filter(c => c.ll_R !== null && Math.abs(c.app - c.tau2) > 1e-6 * Math.max(c.tau2, 1e-12));
  assert.ok(differ.length > 10 && differ.some(c => c.ll_app !== c.ll_R), 'logLik at the page tau2 is not just metafor\'s own');
  assert.ok(cases.filter(c => c.ll_zero !== null && c.tau2 > 1e-3 * unit2(ref.networks[c.name])).every(c => c.ll_zero < c.ll_app),
    'logLik at tau2 = 0 is below the maximum wherever the maximum is clearly interior');
});

test('(3) REML and ML are unit-free: x1e-6 to x1e6', () => {
  const picks = [...new Set(cases.filter(c => c.tau2 > 0).map(c => c.name))].filter((n, i, a) => i % Math.ceil(a.length / 6) === 0);
  for (const name of picks) for (const m of ['REML', 'ML']) {
    const rows = ref.networks[name], r0 = load(rows, m).r;
    for (const s of [1e-6, 1e6]) {
      const r = load(rows, m, s).r, w = `${name} ${m} x${s}`;
      assert.ok(r, `${w} refused`);
      near(r.tau2 / (s * s), r0.tau2, 1e-7, unit2(rows) * 1e-6, `${w} tau2 / s^2`);
      near(r.dbt.Q, r0.dbt.Q, 1e-7, 1, `${w} global Q`);
      for (const x of r0.nodeSplit) near(r.nodeSplit.find(y => y.comparison === x.comparison).z, x.z, 1e-7, 1, `${w} ${x.comparison} z`);
    }
  }
});

test('(4) the model menu offers REML and ML; the exported R script estimates them with lik_tau2', () => {
  const html = readFileSync(new URL('nma-inconsistency/index.html', root), 'utf8');
  assert.match(html, /<option value="REML">/); assert.match(html, /<option value="ML">/);
  const name = cases.find(c => c.multi && c.tau2 > 0).name, rows = ref.networks[name];
  const { c } = harness(), P = c.AlmIncoPlusCore;
  const E = Object.fromEntries(['inputIssue', 'estimateTau2', 'fitNMA', 'nodeSplit', 'dbt'].map(k => [k, c[k]]));
  const base = P.fitAll(E, c.parse(csv(rows)), 'REML');
  assert.equal(base.status, 'ok');
  const script = P.buildRScript({ rows: c.parse(csv(rows)), base });
  assert.match(script, /model <- "REML"/);
  assert.match(script, /lf <- lik_fit\(d, model\)/);
  assert.match(script, /full <- fit\(d, model, 0\.\d+\)/, 'the page tau2 is passed to R');
  assert.match(script, /check_lik\("REML tau2 vs metafor", /);
  assert.match(script, /tau2 = tau2 \/ u\^2/, 'logLik at a fixed tau2 uses rma.mv tau2 (not sigma2)');
  assert.doesNotMatch(script, /sigma2 =/);
  assert.match(script, /rma\.mv\(y, bldiag\(blocks\)/);
  assert.match(script, /1e-6 relative/);
  assert.match(P.methodsText({ base }), /restricted maximum-likelihood \(REML\) τ²/);
});

// (5) The validation panel's live R check (validate/live.js) rebuilds the analysis in R. Before this fix it had
// no REML/ML branch: tau stayed 0, netmeta ran with tau.preset = 0, and every random-effects quantity of a
// REML/ML analysis was reported as an R mismatch. It now certifies the page's tau2 by metafor's likelihood (as
// the exported script's check_lik) and refits at that tau2; otherwise it falls back to metafor's tau2.
function liveScript(state) {
  const { c } = harness();
  const adapter = { contract: { configurations: 0, checks: 0, rule: '' } };
  const el = () => ({ append() {}, textContent: '' });
  Object.assign(c, { AlmIncoValidationAdapter: adapter, AlmValidate: { mount: () => ({}) } });
  c.document.createElement = el;
  const get = c.document.getElementById;
  c.document.getElementById = id => get(id) || el();
  vm.runInContext(readFileSync(new URL('nma-inconsistency/validate/live.js', root), 'utf8'), c);
  return adapter.live.buildScript(state);
}
test('(5) the live R check estimates REML/ML tau2 with metafor and refits at the certified page tau2', () => {
  const R = cases.find(c => !c.multi && c.method === 'REML' && c.tau2 > 1e-3 * unit2(ref.networks[c.name]));
  const rows = ref.networks[R.name], { c, r } = load(rows, 'REML');
  const s = liveScript({ rows: c.parse(csv(rows)), state: r });
  assert.match(s, /lik_fit <- function\(d, method, tau2 = NA\)/, 'metafor likelihood fit embedded');
  assert.match(s, /rma\.mv\(y, bldiag\(blocks\)/);
  assert.ok(s.includes(`app_tau2 <- ${r.tau2.toPrecision(17)}`), 'the page tau2 is passed at full precision');
  assert.match(s, /lf <- lik_fit\(d, model\); la <- lik_fit\(d, model, app_tau2\)/);
  assert.match(s, /tau <- sqrt\(if \(isTRUE\(ok\)\) app_tau2 else lf\$tau2\)/);
  assert.ok(s.indexOf('lik_fit(d, model)') < s.indexOf('m <- netmeta('), 'tau is set before netmeta uses it as tau.preset');
  // FE / DL / PM scripts are unchanged by the REML/ML branch apart from the guarded block.
  const fe = load(rows, 'DL');
  assert.match(liveScript({ rows: fe.c.parse(csv(rows)), state: fe.r }), /if\(model %in% c\('REML','ML'\)\)/);
});
