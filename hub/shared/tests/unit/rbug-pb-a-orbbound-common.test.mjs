// Copas page, outcome-reporting-bias bound (metasens::orbbound): the common-effect row is shifted by a
// bound that was computed with the random-effects tau. The page must say so and give the tau = 0 bound.
//
// Fault class: a bound applied to the wrong model (found while checking the page against fault classes
// seen in publication-bias R packages: orbbound() adds the tau-based bound to the common-effect estimate).
// The Copas & Jackson (2004) bound is
//   (k + m)/k * dnorm(qnorm(k/(k + m))) * sum(1/s_i) / sum(1/s_i^2),   s_i^2 = seTE_i^2 + tau^2,
// and under the common-effect model tau is 0. metasens (and the page, which reproduces it) uses the
// random-effects tau for both rows. Project rule: keep the R-matching value and add a visible note.
//
// Reference: metasens 1.5-3 on meta 8.3-0 (R 4.5.1, webR), orbbound(metagen(TE, seTE, method.tau = "REML"),
// k.suspect = c(1, 2, 5)) and the same with tau = 0, for the 12 studies below:
//   maxbias          -0.0159866917057268 -0.0269197115861207 -0.0499146176155037
//   common$TE         0.288748940992975   0.277815921112581   0.254821015083198
//   maxbias, tau = 0 -0.0141172635563153 -0.0237718141011705 -0.0440777757625952
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ORB = createRequire(import.meta.url)(path.join(here, '../../../../copas/copas-orbbound.js'));
const TE = [0.547, 0.237, 0.449, -0.24, 0.734, 0.577, 0.519, 0.255, 0.688, -0.462, 0.286, 0.135];
const SE = [0.297, 0.113, 0.097, 0.345, 0.319, 0.224, 0.333, 0.057, 0.213, 0.45, 0.056, 0.232];
const r = ORB.fit(TE, SE, { method_tau: 'REML', level_ma: 0.95, settings: { k_suspect: [1, 2, 5] } });
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-12, `${msg}: ${a} vs ${b}`);

test('the displayed rows are metasens\'s (unchanged)', () => {
  [-0.0159866917057268, -0.0269197115861207, -0.0499146176155037].forEach((v, i) => near(r.maxbias[i + 1], v, 'maxbias'));
  [0.288748940992975, 0.277815921112581, 0.254821015083198].forEach((v, i) => near(r.common.TE[i + 1], v, 'common TE'));
});

test('the bound under the common-effect model (tau = 0) is reported beside them', () => {
  assert.ok(r.common_tau0, 'fit.common_tau0 is missing');
  [-0.0141172635563153, -0.0237718141011705, -0.0440777757625952].forEach((v, i) => near(r.common_tau0.maxbias[i + 1], v, 'maxbias at tau = 0'));
  near(r.common_tau0.TE[1], 0.304735632698701 - 0.0141172635563153, 'common estimate shifted by the tau = 0 bound');
  assert.equal(Math.abs(r.common_tau0.maxbias[0]), 0);     // -0 when left, as R prints it
});

test('the note says which tau the common-effect row was shifted with', () => {
  const note = ORB.commonNote(r);
  assert.match(note, /common.effect/i);
  assert.match(note, /tau = 0\.0305/);
  assert.match(note, /-0\.0141/);
  assert.match(note, /metasens/);
  // tau = 0 (entered or estimated): both bounds coincide, no note
  const r0 = ORB.fit(TE, SE, { method_tau: 'REML', level_ma: 0.95, settings: { k_suspect: [1], tau: 0 } });
  assert.equal(ORB.commonNote(r0), null);
});

test('the page shows the note under the common-effect table', () => {
  const html = readFileSync(path.join(here, '../../../../copas/index.html'), 'utf8');
  assert.match(html, /id="orb-common-note"/);
  const js = readFileSync(path.join(here, '../../../../copas/copas-orbbound.js'), 'utf8');
  assert.match(js, /orb-common-note/);
});
