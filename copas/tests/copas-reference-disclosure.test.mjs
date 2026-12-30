// PR #1191: numerical counterexamples to the equivalence/export claims.
// Inputs are the committed R-validation fixtures; no R installation is needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const CC = require('../../shared/copas-core.js');
const ADV = require('../copas-advanced.js');
const F = require('../../HTA/src/engine/frontierMeta.js');
const fx = require('../../hub/shared/tests/unit/hta-copas-r-validation.json');
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const html = read('../index.html');

test('the HTA notice allows an adjusted estimate to be withheld after the second start', () => {
  const c = fx.cases.find(c => c.data === 'hta_unit');
  const studies = c.y.map((y, i) => ({ effect: y - 1e-12 * ((i % 3) - 1), se: c.se[i] }));
  const fit = new F.AdvancedPublicationBias().copasModel(studies);
  assert.equal(fit.refused, null);
  assert.equal(fit.adjustedEstimate.available, false);
  assert.ok(fit.residualBiasSecondStartBetter > 0);
  // Local R 4.6.0 / metasens 1.5-3 returns 0.74610325750443407 for these inputs.
  const ui = read('../../HTA/src/ui/advancedUI.js');
  assert.doesNotMatch(ui, /the adjusted estimates are the same/);
  assert.match(ui, /second start can change the selected adjusted estimate or cause it to be withheld/);
});

test('the Copas footer does not promise equal adjusted estimates', () => {
  assert.doesNotMatch(html, /the adjusted estimates are the same/);
  assert.match(html, /second start can change the selected adjusted estimate or cause it to be withheld/);
  assert.doesNotMatch(html, /maximisation is a projected-gradient routine/);
  assert.match(html, /7 in 7|in 7, and <code>pval\.rsb<\/code> then differs/);
  assert.match(html, /not re-run since/);
});

test('sim03: the exported script gives the page\'s estimate and the one of metasens side by side', () => {
  const c = fx.cases.find(c => c.data === 'sim03');
  const snap = { TE: c.y, seTE: c.se, labels: c.y.map((_, i) => String(i + 1)),
    method_tau: 'REML', ngrid: 20, level_ma: 0.95, sign_rsb: 0.5, settings: {} };
  const fit = CC.copas({ ...snap, ...CC.metaforREML(c.y, c.se) });
  assert.equal(fit.refused, null);
  assert.ok(fit.rsb_second_start_better > 0);
  // The committed R p-values and line estimates also support sign.rsb = 0.5.
  const selected = CC.adjustSelection(c.copas.pval_rsb, snap.sign_rsb);
  const reference = c.copas.TE_slope[selected - 1];
  assert.ok(Number.isFinite(reference));
  assert.ok(Math.abs(fit.TE_adjust - reference) > 0.01);
  const script = ADV.rScript({ ...snap, shown: { te: fit.TE_adjust, se: fit.seTE_adjust } });
  assert.match(script, /the fit shown on the page, and what metasens::copas\(\) itself gives/);
  assert.match(script, /can change which point/);
  assert.match(script, /or cause it to be withheld/);
  assert.match(script, /show\("Result shown on the page/);
  assert.match(script, /show\("metasens::copas\(\) with these settings \(one start\)", result\(fit\$pval\.rsb\)\)/);
  assert.doesNotMatch(script, /does not reproduce the displayed fit/);
  assert.doesNotMatch(script, /last digits|projected gradient/);
  assert.match(script, /fit <- metasens::copas\(m,/);
});

test('the download button and completion message say what the R script gives', () => {
  const button = html.match(/<button[^>]*id="btn-rscript"[^>]*>[\s\S]*?<\/button>/)[0];
  assert.match(button, /Download an R script of this fit/);
  assert.match(button, /what unmodified metasens::copas\(\) gives/);
  assert.match(button, /In most cases R gives the page's result again/);
  assert.match(html, /prints the result shown here and what metasens::copas\(\) gives/i);
  assert.doesNotMatch(html, /does not reproduce the displayed fit/);
});

test('HTA invalidates the old cache while precaching both the engine and its notice', () => {
  const sw = read('../../HTA/service-worker.js');
  const cache = sw.match(/const CACHE_NAME = '([^']+)'/)[1];
  assert.notEqual(cache, 'hta-pro-v1.0.5-copas-ak-threshold-pubbias');
  assert.match(sw, /'\.\.\/shared\/copas-core\.js'/);
  assert.match(sw, /'\.\/src\/ui\/advancedUI\.js'/);
});
