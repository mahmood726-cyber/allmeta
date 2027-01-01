// mapriors: the page's MAPEngine against RBesT's own gMAP() (Stan MCMC) and automixfit() on the 85-configuration
// PREREG corpus (mapriors/validate/PREREG.md section 2). Reference: mapriors-gmap-r-validation.R -> mapriors-gmap-r-validation.json.
// The engine is read out of mapriors/index.html (mapriors-r-validation-engine.mjs), not copied.
//   B1  MAP predictive (mean, sd, 2.5/50/97.5 %), beta (mean, sd), tau (mean, median):
//       |page - R| <= 4 * MCSE_R + 1e-6 * max(1, |R|)         (PREREG section 3, scope B1; MCSE from posterior::mcse_*)
//   B2  mixture fit: mixture mean |diff| <= 4 * MCSE_R(mean) + 0.01 * sd_R; mixture sd |ratio - 1| <= 0.05;
//       ESS (morita) of the w = 0.2 robustified mixture |ratio - 1| <= 0.10   (PREREG section 3, scope B2)
// A configuration whose RBesT run had a divergent transition or Rhat > 1.01 is an ORACLE failure (PREREG section 1):
// it is listed and not compared. Disagreements are findings and are NOT tuned away: the last test pins the exact
// list of failing checks, so a change in either direction (page or reference) turns it red.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEngine } from '../../hub/shared/tests/unit/mapriors-r-validation-engine.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const R = JSON.parse(fs.readFileSync(path.join(here, 'mapriors-gmap-r-validation.json'), 'utf8'));
const E = loadEngine();

// Failing checks recorded in the stored run (page and RBesT disagree beyond the preregistered band).
const KNOWN_DISAGREEMENTS = JSON.parse(fs.readFileSync(path.join(here, 'mapriors-gmap-r-validation-known.json'), 'utf8'));
const KNOWN_ORACLE_FAILURES = KNOWN_DISAGREEMENTS.oracle_failures;

const tally = { checks: 0, failures: [], oracle: [], compared: 0, detail: [] };
const check = (id, what, page, ref, tol) => {
  assert.ok([page, ref, tol].every(Number.isFinite) && tol >= 0, `${id}|${what}: non-finite value or invalid tolerance`);
  tally.checks++;
  const d = Math.abs(page - ref);
  if (!(Number.isFinite(page) && Number.isFinite(ref) && d <= tol)) { tally.failures.push(`${id}|${what}`); tally.detail.push({ id, what, page, R: ref, tol, bands: d / (tol || 1) }); }
};
const sigmaOf = (c) => (c.family === 'normal' ? c.sigma : undefined);

test('reference file: 85 configurations (4 package + 45 binary grid + 30 continuous grid + 6 probes), RBesT 1.12', () => {
  assert.equal(R.configs.length, 85);
  assert.match(R.reference, /RBesT 1\.12/);
  assert.equal(R.mcmc.chains, 4); assert.equal(R.mcmc.post_warmup_per_chain, 5000);
  for (const c of R.configs) {
    assert.equal(c.id, c.cfg.id);
    assert.ok(Number.isInteger(c.divergent) && c.divergent >= 0);
    assert.ok(Number.isFinite(c.rhat_max));
    assert.equal(c.oracle_ok, c.divergent === 0 && c.rhat_max <= 1.01, c.id);
  }
  assert.equal(new Set(R.configs.map((c) => c.id)).size, 85);
  assert.equal(R.configs.filter((c) => c.id.startsWith('pkg-')).length, 4);
  assert.equal(R.configs.filter((c) => c.id.startsWith('bin-')).length, 45);
  assert.equal(R.configs.filter((c) => c.id.startsWith('cont-')).length, 30);
  assert.equal(R.configs.filter((c) => c.id.startsWith('probe-')).length, 6);
});

for (const c of R.configs) {
  test(`${c.id}: page engine against RBesT gMAP + automixfit`, async () => {
    // Let the reporter flush progress between expensive quadrature/EM fits.
    await new Promise(resolve => setImmediate(resolve));
    if (!c.oracle_ok) { tally.oracle.push(c.id); return; }
    tally.compared++;
    const g = c.cfg, normal = g.family === 'normal';
    const arr = (x) => (Array.isArray(x) ? x : [x]);
    const options = normal
      ? { family: 'normal', data: arr(g.y).map((y, i) => ({ y, se: arr(g.se)[i] })), tauScale: g.tauScale, betaMean: g.betaMean, betaSD: g.betaSD, sigma: g.sigma }
      : { family: 'binomial', data: arr(g.r).map((r, i) => ({ r, n: arr(g.n)[i] })), tauScale: g.tauScale, betaMean: g.betaMean, betaSD: g.betaSD };
    const r = E.gMAP(options);
    const tol = (m, ref) => 4 * m + 1e-6 * Math.max(1, Math.abs(ref));
    const P = c.pred, M = P.mcse;
    check(c.id, 'MAP mean', r.predictive.mean, P.mean, tol(M.mean, P.mean));
    check(c.id, 'MAP sd', r.predictive.sd, P.sd, tol(M.sd, P.sd));
    [r.predictive.q2_5, r.predictive.q50, r.predictive.q97_5].forEach((q, i) => check(c.id, `MAP q${['2.5', '50', '97.5'][i]}`, q, arr(P.q)[i], tol(arr(M.q)[i], arr(P.q)[i])));
    check(c.id, 'beta mean', r.beta.mean, c.beta.mean, tol(c.beta.mcse.mean, c.beta.mean));
    check(c.id, 'beta sd', r.beta.sd, c.beta.sd, tol(c.beta.mcse.sd, c.beta.sd));
    check(c.id, 'tau mean', r.tau.mean, c.tau.mean, tol(c.tau.mcse.mean, c.tau.mean));
    check(c.id, 'tau median', r.tau.median, c.tau.median, tol(c.tau.mcse.median, c.tau.median));
    // B2: the page's mixture fit against RBesT automixfit
    if (c.mix.error) { tally.failures.push(`${c.id}|automixfit error`); return; }
    const mix = E.fitMixture(r, { draws: 4000, seed: 36 }), sm = E.summary(mix);
    check(c.id, 'mixture mean', sm.mean, c.mix.mean, 4 * M.mean + 0.01 * P.sd);
    check(c.id, 'mixture sd ratio', sm.sd / c.mix.sd, 1, 0.05);
    const sigma = sigmaOf(g);
    const rob = E.robustify(mix, 0.2, normal ? sm.mean : 0.5, 1, sigma);
    const ess = E.ess(rob, 'morita', sigma);
    check(c.id, 'robust Morita ESS ratio', ess / c.mix.ess_robust.morita, 1, 0.10);
  });
}

test('summary: counts of compared configurations, oracle failures and disagreements are exactly the recorded ones', () => {
  console.log(`# mapriors gMAP/automixfit: ${tally.compared} configurations compared, ${tally.oracle.length} oracle failures [${tally.oracle.join(', ')}], ${tally.checks} checks, ${tally.failures.length} outside the band`);
  if (process.env.MAPRIORS_DUMP) fs.writeFileSync(process.env.MAPRIORS_DUMP, JSON.stringify({ checks: tally.checks, compared: tally.compared, oracle: tally.oracle, detail: tally.detail }, null, 1));
  assert.equal(tally.compared, 83);
  assert.equal(tally.checks, 996);
  assert.equal(tally.compared + tally.oracle.length, 85);
  assert.deepEqual(tally.oracle.sort(), [...KNOWN_ORACLE_FAILURES].sort());
  assert.deepEqual(tally.failures.sort(), [...KNOWN_DISAGREEMENTS.failures].sort(),
    'the set of page-vs-RBesT disagreements changed: investigate, do not edit the list to make this pass');
});
