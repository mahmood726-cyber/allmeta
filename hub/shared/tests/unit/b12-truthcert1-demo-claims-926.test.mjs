// Truthcert1 (TruthCert Pairwise Pro, production page): the Demos tab stated results the page does not compute.
// Break test of #926, 17 Dec 2026. The DDMA result is recorded as skipped on this page (its tab says so), yet the
// demo cards said "DDMA shows 97.5% P(benefit)", "DDMA confirms: 99.99% P(benefit), 99% P(>20% reduction)",
// "only 5% P(HR<0.85)" and "DDMA correctly shows ~50% P(benefit)". The other fixed numbers did not match a run either:
//   SGLT2_ACM card "HR 0.92 (0.86-0.99), p=0.03"; the page (REML, as loaded) gives OR 0.896 (0.831 to 0.967), p 0.0046
//   SGLT2_CV_DEATH_HFPEF card "HR 0.88 (0.77-1.00), p=0.05"; the page gives OR 0.882 (0.772 to 1.006), p 0.062
//   BCG card "I2 > 90%"; the six trials of the demo give I2 85.1% (R: rma(method="REML") on the same six, 85.1%)
// A demo card now describes its data set and states no result. The DDMA tab no longer lists what DDMA "includes".
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.TC1_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../Truthcert1');
const SRC = fs.readFileSync(path.join(ROOT, 'app.min.js'), 'utf8');
const HTML = fs.readFileSync(path.join(ROOT, 'TruthCert-PairwisePro-v1.0-production.html'), 'utf8');

// the object literal that follows `marker`, by brace matching (strings are skipped)
function literal(src, marker) {
  const i = src.indexOf(marker);
  assert.ok(i >= 0, `${marker} not found`);
  let j = src.indexOf('{', i), d = 0, q = null;
  const start = j;
  for (; j < src.length; j++) {
    const ch = src[j];
    if (q) { if (ch === '\\') j++; else if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'" || ch === '`') q = ch;
    else if (ch === '{') d++;
    else if (ch === '}' && --d === 0) return src.slice(start, j + 1);
  }
  throw new Error('unbalanced literal after ' + marker);
}
const DEMOS = vm.runInNewContext('(' + literal(SRC, 'const DEMO_DATASETS=') + ')');
const panel = SRC.slice(SRC.indexOf('function renderDemosPanel('), SRC.indexOf('function renderCrossDisciplinaryPanel('));

test('the page records the DDMA result as skipped (so no DDMA probability exists to quote)', () => {
  assert.match(SRC, /\bM=\{\s*skipped:!0\s*\}/);
  assert.match(SRC, /ddma:M,/);
});

test('no demo card states a DDMA probability or any other fixed result', () => {
  const keys = Object.keys(DEMOS);
  assert.ok(keys.length >= 16, String(keys.length));
  const bad = keys.filter(k => /DDMA|P\(|p\s*=|\d/.test(DEMOS[k].teaching_point || '')).map(k => `${k}: ${DEMOS[k].teaching_point}`);
  assert.deepEqual(bad, []);
});

test('the Demos tab headings and introduction do not say what DDMA shows', () => {
  assert.ok(panel.length > 500, 'renderDemosPanel not found');
  assert.doesNotMatch(panel, /DDMA/);
});

test('the DDMA tab does not list contents for an analysis it does not compute', () => {
  const i = HTML.indexOf('id="ddma-results"');
  assert.ok(i > 0);
  const body = HTML.slice(i, HTML.indexOf('</section>', i));
  assert.match(body, /is not computed on this page/);
  assert.doesNotMatch(body, /Includes:/);
});
