// dosehtml: no copy of Dose Response Pro may still show a fitted result.
// The page's fitters use absolute doses with a free intercept and ignore each study's reference dose (README), so the
// page was switched off and points to ../dose-response-ma/. One copy was missed: dosehtml/Submission/dose-response-pro.html
// still had a visible "Run Analysis" button and showed a pooled result for the sample data (found 24 Dec 2026 while
// checking the pages against the dosresmeta 2.2.0 fault register; class: reference dose / first-row reference, I017).
// This test finds every copy by content, not by a list of names, so a new copy cannot be missed the same way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
function htmlUnder(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'archive' || name === '_archive') continue;
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) htmlUnder(p, out); else if (/\.html?$/i.test(name)) out.push(p);
  }
  return out;
}
const pages = htmlUnder(path.join(ROOT, 'dosehtml')).filter(p => /function\s+(solveGLS|runAnalysis)\s*\(/.test(readFileSync(p, 'utf8')));

test('dosehtml: the copies with fitting code are found (live page, old versions, e156 assets, Submission)', () => {
  const rel = pages.map(p => path.relative(ROOT, p).split(path.sep).join('/'));
  assert.ok(rel.includes('dosehtml/Submission/dose-response-pro.html'), rel.join(', '));
  assert.ok(rel.includes('dosehtml/dose-response-pro.html'));
  assert.ok(rel.length >= 9, `found ${rel.length}: ${rel.join(', ')}`);
});

for (const p of pages) {
  const rel = path.relative(ROOT, p).split(path.sep).join('/');
  test(`${rel}: cannot show a fitted result`, () => {
    const html = readFileSync(p, 'utf8');
    if (rel === 'dosehtml/dose-response-pro.html') {
      // the live page: data check only; runAnalysis refuses and no control calls a fitter
      const body = html.slice(html.indexOf('function runAnalysis()'), html.indexOf('function resetDerivedResultsDisplay'));
      assert.match(body, /This page does not fit curves/);
      assert.doesNotMatch(body, /solveGLS|analysisResults\s*=\s*\{/);
      assert.doesNotMatch(html, /onclick="runAnalysis\(\)"/);
      return;
    }
    const at = html.indexOf('<body');
    const head = html.slice(at, at + 1200);
    assert.match(head, /<style>body > \*:not\(#fit-notice\) \{ display: none !important; \}<\/style>/, 'everything except the notice is hidden');
    assert.match(head, /id="fit-notice"[\s\S]*This old page is switched off/);
    const link = head.match(/href="([^"]*dose-response-ma\/)"/);
    assert.ok(link, 'links to Dose-Response MA');
    assert.ok(existsSync(path.join(path.dirname(p), link[1], 'index.html')), `link resolves from ${rel}: ${link[1]}`);
  });
}
