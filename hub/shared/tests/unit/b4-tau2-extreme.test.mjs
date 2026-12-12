// [B4] KNOWN_BUGS row B4: a Paule-Mandel tau^2 root search that stopped at a 2^30 ceiling and reported
// the ceiling as tau^2. This pins the two B4 pages that estimate tau^2 against metafor:
//   nma-meta-reg     -> shared/nma-meta-regression.js (REML since df7a2fef / PR #505; netmetareg uses REML)
//   transportability -> shared/transportability-v1.js (its own Paule-Mandel search, 60-doubling bracket)
//   nma-dose-response-app tau^2 panel -> shared/ma-core.js tau2PM / tau2REML (intercept-only)
// on an input whose tau^2 (about 5.9e9) is more than five times 2^30, plus a moderate-scale control.
// Reference: tests/fixtures/b4-tau2-extreme-reference.R -> .json (metafor rma, mods = ~ x and intercept-only).
//
// B4_NMR_ENGINE / B4_TRANSPORT_ENGINE / B4_MACORE_ENGINE may name another engine file (absolute path) so the same assertions
// can be run against a pre-fix engine to show they fail there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../../../../', import.meta.url);
const require = createRequire(import.meta.url);
const ref = JSON.parse(readFileSync(new URL('tests/fixtures/b4-tau2-extreme-reference.json', root), 'utf8'));
const CEILING = 2 ** 30;
assert.equal(ref.two_pow_30, CEILING);

const nmrPath = process.env.B4_NMR_ENGINE || fileURLToPath(new URL('shared/nma-meta-regression.js', root));
const transportPath = process.env.B4_TRANSPORT_ENGINE || fileURLToPath(new URL('shared/transportability-v1.js', root));
const corePath = process.env.B4_MACORE_ENGINE || fileURLToPath(new URL('shared/ma-core.js', root));
// transport() takes its Knapp-Hartung t quantile from shared/ma-core.js (window/globalThis.AlmMaCore); the
// dose-response page's tau^2 panel calls AlmMaCore.tau2PM / tau2REML. The current core is always loaded for
// transport(); B4_MACORE_ENGINE (a pre-fix ma-core.js) is used only for the tau2PM / tau2REML checks.
const currentCore = require(fileURLToPath(new URL('shared/ma-core.js', root)));
const core = corePath === fileURLToPath(new URL('shared/ma-core.js', root)) ? currentCore : (() => {
  const saved = globalThis.AlmMaCore; const c = require(corePath); globalThis.AlmMaCore = saved; return c;
})();
const nmr = require(nmrPath);
const transport = require(transportPath);

function relErr(a, b) { return Math.abs(a - b) / Math.max(1, Math.abs(b)); }
function assertTau2(got, want, label) {
  assert.ok(Number.isFinite(got), `${label}: tau2 is finite (got ${got})`);
  assert.ok(relErr(got, want) <= 1e-9, `${label}: tau2 ${got} vs metafor ${want} (relative ${relErr(got, want)})`);
}

for (const name of ['extreme', 'moderate']) {
  const d = ref[name];
  test(`nma-meta-reg engine REML tau2 matches metafor REML (${name})`, () => {
    assert.equal(d.yi.length, 8);
    const rows = d.yi.map((yi, i) => ({ studyId: 'S' + (i + 1), trtA: 'A', trtB: 'B', yi, sei: Math.sqrt(d.vi[i]), covariate: d.x[i] }));
    const fit = nmr.fit(rows, ['A', 'B'], { method: 'REML' });
    assert.equal(fit.ok, true, 'fit is ok');
    assert.equal(fit.converged, true, 'REML iteration converged');
    assert.equal(fit.method, 'REML', 'the page engine fits REML (the netmetareg estimator)');
    assertTau2(fit.tau2, d.tau2_REML, `nma-meta-reg ${name}`);
    if (name === 'extreme') assert.ok(fit.tau2 > CEILING, `tau2 ${fit.tau2} exceeds 2^30`);
  });

  test(`transportability Paule-Mandel tau2 matches metafor PM (${name})`, () => {
    const studies = d.yi.map((est, i) => ({ est, se: Math.sqrt(d.vi[i]), x: d.x[i] }));
    const out = transport.transport({ studies, target: 4.5 });
    assert.equal(out.ok, true, `transport ok (${out.error || ''})`);
    assert.equal(out.k, 8);
    assertTau2(out.tau2, d.tau2_PM, `transportability ${name}`);
    if (name === 'extreme') assert.ok(out.tau2 > CEILING, `tau2 ${out.tau2} exceeds 2^30`);
    assertTau2(transport._tau2PM(d.yi, d.x, d.vi), d.tau2_PM, `transportability _tau2PM ${name}`);
  });

  test(`ma-core tau2PM / tau2REML (dose-response tau^2 panel) match metafor intercept-only (${name})`, () => {
    const pm = core.tau2PM(d.yi, d.vi), reml = core.tau2REML(d.yi, d.vi);
    assertTau2(pm, d.tau2_PM_intercept, `ma-core tau2PM ${name}`);
    assertTau2(reml, d.tau2_REML_intercept, `ma-core tau2REML ${name}`);
    if (name === 'extreme') {
      assert.ok(pm > CEILING, `tau2PM ${pm} exceeds 2^30`);
      assert.ok(reml > CEILING, `tau2REML ${reml} exceeds 2^30`);
    }
  });
}
