// Bug-bench against the metaSEM 2.0 register, lane D: where MASEM / mediation / SEM-fit code lives in the repo and
// which of it a user can reach. This pins the inventory so that the unreachable code stays unreachable until it is
// replaced by real estimators (see LANE_D.md in the project files for the findings).
//
//   1. IPD-Meta-Pro/ipd-meta-pro.html, object MetaAnalyticSEM, menu "Analysis > MASEM Mediation": REACHABLE.
//      A simplified estimator: per-cell DerSimonian-Laird pooling of Fisher z, then closed-form paths of the saturated
//      X -> M -> Y model. No 'osmasem' option exists in the dialog; the engine's `method` and `covariates` options
//      are not offered to the user.
//   2. IPD-Meta-Pro/dev/modules/02_18_network-meta-analysis.js, function runMediationAnalysis ("Causal Mediation
//      Analysis"): NOT in the built page. It multiplies the raw-scale path a by a b fitted on the standardised
//      mediator, so its indirect effect is wrong by a factor SD(M): it must not be built in as it is.
//   3. HTA/src/engine/frontierMeta.js, class MediationAnalysisHTA: loaded by HTA/index.html but called by nothing.
//      Its results are constants that do not depend on the data (direct 0.2, indirect 0.3 x 0.4, CFI 0.98,
//      TLI 0.97, RMSEA 0.03, SRMR 0.02; `estimator` and the path model are ignored): placeholders, not estimators.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');

test('IPD-Meta-Pro: one mediation engine is built in, and the unbuilt raw-a x standardised-b one is absent', () => {
  const html = read('IPD-Meta-Pro/ipd-meta-pro.html');
  assert.equal(html.split('const MetaAnalyticSEM = {').length - 1, 1);
  assert.ok(html.includes('onclick="showMediationAnalysis()"'), 'menu entry exists');
  assert.ok(!html.includes('Causal Mediation Analysis'), 'dev module 02_18 runMediationAnalysis is not in the built page');
  assert.ok(!/function runMediationAnalysis\s*\(/.test(html));
  // the engine names an 'osmasem' method in a comment only; the dialog offers no such choice
  assert.equal((html.match(/osmasem/gi) || []).length, 1);
  assert.ok(!/<option[^>]*>[^<]*OSMASEM/i.test(html));
  // the unbuilt function still has the fault described above
  const dev = read('IPD-Meta-Pro/dev/modules/02_18_network-meta-analysis.js');
  assert.ok(dev.includes('multipleRegression([A, M_std], Y)') && dev.includes('const a_result = simpleRegression(A, M);'));
});

test('HTA: MediationAnalysisHTA (placeholder constants) is not called from any script the page loads', () => {
  const index = read('HTA/index.html');
  assert.ok(index.includes('src/engine/frontierMeta.js'), 'the class is loaded');
  const srcs = [...index.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]).filter((s) => s.startsWith('src/'));
  const inline = index.replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/g, '');
  assert.ok(!/MediationAnalysisHTA|pathAnalysisHTA|causalMediation\s*\(/.test(inline), 'no inline use');
  for (const s of srcs) {
    if (s === 'src/engine/frontierMeta.js') continue;
    const t = read(path.join('HTA', s));
    assert.ok(!/MediationAnalysisHTA|pathAnalysisHTA|causalMediation\s*\(/.test(t), s + ' does not use the mediation class');
  }
  // and they are placeholders: two different data sets give the same "fit indices" and direct effect
  const C = (() => { const m = { exports: {} }; new Function('module', 'exports', read('HTA/src/engine/frontierMeta.js'))(m, m.exports); return m.exports; })();
  const me = new C.MediationAnalysisHTA();
  const d1 = Array.from({ length: 50 }, (_, i) => ({ treatment: i % 2, mediator: i, outcome: 3 * i }));
  const d2 = Array.from({ length: 50 }, (_, i) => ({ treatment: i % 2, mediator: Math.sin(i), outcome: -i * i }));
  const a = me.pathAnalysisHTA(d1, 'x'), b = me.pathAnalysisHTA(d2, 'y', { estimator: 'wls' });
  assert.deepEqual(a.modelFit, b.modelFit);
  assert.deepEqual(a.modelFit, { cfi: 0.98, tli: 0.97, rmsea: 0.03, srmr: 0.02 });
  assert.equal(me.causalMediation(d1).naturalDirectEffect.estimate, me.causalMediation(d2).naturalDirectEffect.estimate);
});

test('no other page outside the two above names TSSEM, OSMASEM, RMSEA, CFI or TLI in its own code', () => {
  // top-level page folders and shared engines; archives, vendored bundles, R shinylive and benchmark data are not pages
  const skip = new Set(['IPD-Meta-Pro', 'HTA', 'r-shiny', 'benchmark', 'node_modules', 'docs', 'hub', 'tests', 'Pairwiseai', 'dosehtml', 'nma-dose-response-app', 'evidenceos', 'paper', 'audit', 'validation']);
  const hits = [];
  for (const dir of readdirSync(root)) {
    if (skip.has(dir) || dir.startsWith('.')) continue;
    const full = path.join(root, dir);
    if (!statSync(full).isDirectory()) continue;
    for (const f of readdirSync(full)) {
      if (!/\.(js|html)$/.test(f)) continue;
      const t = readFileSync(path.join(full, f), 'utf8');
      if (/\b(TSSEM|OSMASEM|RMSEA)\b|\bCFI\s*[=:]|\bTLI\s*[=:]/.test(t)) hits.push(dir + '/' + f);
    }
  }
  assert.deepEqual(hits, []);
});
