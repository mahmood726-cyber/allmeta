// NMA dose-response docs listed methods as features although the page refuses to run them. Each method named here must
// stay under "Switched off" in the README, and must really be refused by the page. If a method is validated and
// switched on, move it in the README and delete its line here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../../../../nma-dose-response-app/', import.meta.url);
const read = f => readFileSync(new URL(f, root), 'utf8').replace(/\r\n/g, '\n');
const REFUSED = {
  'Begg-Mazumdar': 'runBeggMazumdar', 'Peters': 'runPeters', 'Macaskill': 'runMacaskill', 'Deeks': 'runDeeks',
  'trim-and-fill': 'runTrimFill', 'PET-PEESE': 'runPETPEESE', 'Vevea-Hedges': 'runVeveaHedges', 'Copas': 'runCopas',
  '3PSM': 'run3PSM', 'Rosenthal': 'runRosenthal', 'Rosenberg': 'runRosenberg', 'z-curve': 'runZCurve',
  'Hartung-Knapp': 'useKnappHartung', 'prediction intervals': 'showPredictionInterval', 'Q-profile': 'runQProfile',
  'node-splitting': 'exportNodeSplit', 'design-by-treatment': 'runDesignByTreatment', 'transitivity': 'runTransitivity',
  'component NMA': 'runComponentNMA', 'Gaussian process': 'fitGP', 'optimal-dose': 'findOptimalDose',
  'bivariate': 'runBivariateMA', 'HSROC': 'runHSROC', 'one-stage': 'runOneStageIPD', 'RMST': 'poolRMST',
  'Bayesian model averaging': 'runBMA', 'living-review': 'runLivingReview', 'GRIME': 'runGRIME'
};

await import(new URL('ui-policy.js', root));
const app = read('app.js');
const start = app.indexOf('const UNVALIDATED_CONTROLS = {');
const list = app.slice(start, app.indexOf('\n  };', start));
const refusedIds = new Set([...Object.keys(globalThis.NmaUiPolicy.unavailableControls()), ...[...list.matchAll(/^ {4}(\w+):/gm)].map(m => m[1])]);

const readme = read('README.md');
const from = readme.indexOf('### Switched off');
const off = readme.slice(from, readme.indexOf('### Page features'));
const features = readme.slice(readme.indexOf('## Features'), from);

for (const [name, id] of Object.entries(REFUSED)) test(`${name}: refused by the page and listed only as switched off`, () => {
  assert.ok(start > 0 && from > 0);
  assert.ok(refusedIds.has(id), `${id} is no longer refused: update the README`);
  assert.ok(off.toLowerCase().includes(name.toLowerCase()), 'missing from "Switched off"');
  assert.ok(!features.toLowerCase().includes(name.toLowerCase()), 'listed as a running feature');
});

test('the start-up guide and example cards do not advertise refused methods', () => {
  const guide = app.slice(app.indexOf('NMA Dose-Response Studio - Quick Start Guide'), app.indexOf('id="quickstart-dismiss"'));
  assert.ok(guide.length > 500);
  for (const claim of ['PET-PEESE', 'trim-fill', 'z-curve', 'ARFIS', 'Use HKSJ', 'All methods validated']) assert.ok(!guide.includes(claim), claim);
  const page = read('index.html');
  for (const claim of ['Comprehensive bias assessment', "Includes Harbord's test", 'Demonstrates SROC curves', 'Shows additive effects']) assert.ok(!page.includes(claim), claim);
});
