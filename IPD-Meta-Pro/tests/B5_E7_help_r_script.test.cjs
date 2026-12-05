'use strict';
// node --test IPD-Meta-Pro/tests/B5_E7_help_r_script.test.cjs
// KNOWN_BUGS E7. Help > "R Validation Code" (#rValidationCode) was a fixed script that
//   - was headed "IPD Meta-Analysis Pro vs archived R metafor 4.8-0 checks" but ran whatever metafor was installed;
//   - took its prediction interval from predict() on a default rma() fit, which is z-based, while the page's
//     prediction interval (MetaAnalysis.predictionInterval, P60) uses t with k - 1 degrees of freedom;
//   - compared nothing with the page's own numbers, although it was offered as "benchmark checks".
// Requirements:
//   1. No version claim it cannot keep: the script reports the metafor version it actually ran
//      (packageVersion("metafor")) and says nothing about an archived 4.8-0.
//   2. Every prediction interval in the script is t with k - 1 df: predict() only on fits with test = "t" or
//      "knha", or an explicit qt(..., k - 1) half-width.
//   3. The script the page hands out embeds the page's own results and prints page-vs-R comparisons with a
//      tolerance and MATCH / MISMATCH; the static copy (seen only without JavaScript) says plainly that it
//      compares nothing.
//   4. R: run the generated script in Rscript on a heterogeneous analysis (tau2 > 0); every comparison says
//      MATCH and R's prediction interval equals the page's to 1e-6 (skipped, with the reason, without R).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { page } = require('./lane-harness.cjs');

const PAGE = process.env.IPD_TEST_PAGE || path.join(__dirname, '..', 'ipd-meta-pro.html');

function staticScript() {
  const html = fs.readFileSync(PAGE, 'utf8');
  const m = html.match(/<pre id="rValidationCode"[^>]*>([\s\S]*?)<\/pre>/);
  assert.ok(m, '#rValidationCode present in the page');
  return m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

// Heterogeneous binary IPD (same set as the A6 lane): 5 studies whose odds ratios differ, tau2 > 0 under REML.
function hetRows() {
  const spec = { A: [0.15, 0.45], B: [0.30, 0.30], C: [0.10, 0.50], D: [0.40, 0.25], E: [0.20, 0.40] };
  const out = [];
  for (const [study, [p1, p0]] of Object.entries(spec)) {
    for (let i = 0; i < 40; i++) {
      const treatment = i % 2, j = Math.floor(i / 2), prob = treatment ? p1 : p0;
      out.push({ study, treatment, event: j < Math.round(prob * 20) ? 1 : 0, time: 1 + i, cov: i / 10 });
    }
  }
  return out;
}

// The script the page hands out: the generator if the page has one, otherwise the static <pre> text.
function handedOut(p) {
  const has = p.run("typeof ipdBuildRValidationScript === 'function'");
  return has ? String(p.run('ipdBuildRValidationScript()')) : staticScript();
}

// a page value is embedded when some numeric literal in the script equals it to 1e-14 (relative)
function embedded(s, x) {
  const nums = (s.match(/-?\d+\.\d+(?:e[-+]?\d+)?/gi) || []).map(Number);
  return nums.some(n => Math.abs(n - x) <= 1e-14 * Math.max(1, Math.abs(x)));
}

function versionHonest(s, where) {
  assert.doesNotMatch(s, /4\.8-0/, where + ': claims an archived metafor 4.8-0');
  assert.doesNotMatch(s, /archived/i, where + ': claims an archived benchmark');
  assert.match(s, /packageVersion\("metafor"\)/, where + ': does not report the metafor version it ran');
}

function piIsT(s, where) {
  // every predict(<fit>) must be on a fit made with test = "t" or "knha"
  for (const m of s.matchAll(/predict\(\s*([A-Za-z_.][\w.]*)/g)) {
    const fit = m[1];
    const def = s.match(new RegExp('(^|\\n)\\s*' + fit.replace(/\./g, '\\.') + '\\s*<-\\s*rma\\(([^\\n]*)'));
    assert.ok(def, where + ': predict(' + fit + ') on a fit not defined by rma() in the script');
    assert.match(def[2], /test\s*=\s*"(t|knha)"/, where + ': predict(' + fit + ') on a z-based rma() fit: ' + def[0].trim());
  }
}

test('E7: the script the page hands out claims no archived metafor 4.8-0 and reports the version it ran', () => {
  versionHonest(handedOut(page()), 'handed-out script');
});

test('E7: the static copy claims no archived metafor 4.8-0 and says it compares nothing', () => {
  const s = staticScript();
  versionHonest(s, 'static copy');
  piIsT(s, 'static copy');
  assert.match(s, /does not compare/i, 'static copy must say plainly that it compares nothing with the page');
});

test('E7: every prediction interval in the script is t with k - 1 df (no predict() on a default z-based rma)', () => {
  const s = handedOut(page());
  piIsT(s, 'handed-out script');
  assert.match(s, /test\s*=\s*"t"|qt\([^)]*k\s*-\s*1/, 'no t(k - 1) prediction interval in the script');
});

test('E7: the script embeds the page\'s own results and prints page-vs-R comparisons with MATCH/MISMATCH', () => {
  const p = page();
  const s = handedOut(p);
  assert.match(s, /MISMATCH/, 'script prints no MATCH/MISMATCH comparison');
  assert.match(s, /tol(erance)?\s*<-/, 'script states no tolerance');
  // the page's own BCG numbers (its engine on the embedded yi/vi) appear in the script, to 1e-14
  const want = p.run(`(function(){var d=BENCHMARK_DATASETS.bcg.studies;var y=d.map(function(s){return s.yi;});
    var v=d.map(function(s){return s.sei*s.sei;});var r=MetaAnalysis.randomEffectsDL(y,v);
    var pi=MetaAnalysis.predictionInterval(r,0.95);return [r.pooled,r.tau2,pi.lower,pi.upper];})()`);
  for (const x of want) assert.ok(embedded(s, x), 'page value ' + x + ' not embedded in the script');
});

test('E7: after an analysis the script embeds that analysis\' studies and the page\'s pooled result and PI', () => {
  const p = page();
  p.analyse(hetRows());
  const r = p.run('({mu: APP.results.pooled.pooled, tau2: APP.results.pooled.tau2, pi: APP.results.pi, y: APP.results.studies.map(function(s){return s.effect;})})');
  assert.ok(r.tau2 > 0, 'heterogeneous data must give tau2 > 0');
  const s = handedOut(p);
  for (const x of [r.mu, r.tau2, r.pi.lower, r.pi.upper, ...r.y]) assert.ok(embedded(s, x), 'analysis value ' + x + ' not embedded');
});

const RSCRIPT = process.env.RSCRIPT || 'Rscript';
const probe = spawnSync(RSCRIPT, ['-e', 'cat(requireNamespace("metafor", quietly = TRUE))'], { encoding: 'utf8', timeout: 300000 });
const R_SKIP = probe.status === 0 && /TRUE/.test(probe.stdout || '') ? false : 'Rscript with metafor not available';

test('E7 R: the generated script runs, every comparison MATCHes, and R\'s PI equals the page\'s to 1e-6 (tau2 > 0)', { skip: R_SKIP }, () => {
  const p = page();
  p.analyse(hetRows());
  const pi = p.run('APP.results.pi');
  assert.ok(p.run('APP.results.pooled.tau2') > 0, 'tau2 > 0');
  const s = handedOut(p);
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'e7-')), 'help_r_code.R');
  fs.writeFileSync(f, s);
  const out = spawnSync(RSCRIPT, ['--vanilla', f], { encoding: 'utf8', timeout: 600000 });
  const txt = (out.stdout || '') + (out.stderr || '');
  assert.equal(out.status, 0, 'Rscript exit ' + out.status + '\n' + txt.slice(-3000));
  const lines = txt.split(/\r?\n/).filter(l => /\b(MATCH|MISMATCH)\s*$/.test(l));
  assert.ok(lines.length >= 10, 'expected the comparisons to be printed, got ' + lines.length + '\n' + txt.slice(-3000));
  assert.deepEqual(lines.filter(l => /MISMATCH\s*$/.test(l)), [], 'mismatches');
  const lb = txt.match(/^R_PI_CURRENT\s+(\S+)\s+(\S+)/m);
  assert.ok(lb, 'script prints R_PI_CURRENT');
  assert.ok(Math.abs(Number(lb[1]) - pi.lower) <= 1e-6, `PI lower page ${pi.lower} R ${lb[1]}`);
  assert.ok(Math.abs(Number(lb[2]) - pi.upper) <= 1e-6, `PI upper page ${pi.upper} R ${lb[2]}`);
  assert.match(txt, /metafor version used by this run:\s*\d/);
});

// Review of PR #794 (Codex), blocker 1: SessionManager.applySession() replaces APP.results and APP.config but not
// APP.analysisSettings, so restored results were labelled and recomputed with the settings of a different run.
// The saved settings belong to APP.results only while APP.lastResults === APP.results (runAnalysis sets both);
// otherwise the script must say the last analysis is not checked, and compare none of it.
test('E7 review: results restored from a session are not checked with another run\'s settings', () => {
  const p = page();
  p.analyse(hetRows());
  p.document.getElementById('reMethod').value = 'FE'; p.run('runAnalysis()');
  p.run('window.__feSession = {data: APP.data, config: Object.assign({}, APP.config), results: APP.results}');
  p.document.getElementById('reMethod').value = 'REML'; p.document.getElementById('useHKSJ').checked = true; p.run('runAnalysis()');
  p.run('SessionManager.applySession(window.__feSession)');
  assert.equal(p.run('APP.results.pooled.tau2'), 0, 'the restored results are the FE ones');
  const s = handedOut(p);
  const sec = s.slice(s.indexOf('== 2.'));
  assert.doesNotMatch(sec, /REML/, 'restored FE results labelled or fitted as REML');
  assert.doesNotMatch(sec, /cmp\("Analysis/, 'restored results compared under settings that are not theirs');
  assert.match(sec, /not recorded/i, 'script must say the settings of the restored results are not recorded');
  assert.match(sec, /does not (check|compare)/i, 'script must say it does not check the restored analysis');
});

// Blocker 2: runAnalysis() applies HKSJ whenever it is selected, fixed effect included (page SE 0.50671 on this
// data = metafor rma(method = "FE", test = "knha") SE), but the exporter dropped HKSJ for FE and compared the
// page's adjusted SE with the unadjusted R SE 0.33092: a guaranteed false MISMATCH.
function feHksj() {
  const p = page();
  p.analyse(hetRows());
  p.document.getElementById('reMethod').value = 'FE'; p.document.getElementById('useHKSJ').checked = true; p.run('runAnalysis()');
  return p;
}
test('E7 review: a fixed-effect analysis run with HKSJ is exported with the HKSJ adjustment the page applied', () => {
  const p = feHksj();
  const o = p.run('({se: APP.results.pooled.se, seU: APP.results.pooled.seUnadjusted})');
  assert.ok(o.se > o.seU, 'the page applied HKSJ to FE (adjusted SE > unadjusted)');
  const s = handedOut(p);
  const sec = s.slice(s.indexOf('== 2.'));
  assert.match(sec, /method FE \+ HKSJ/, 'section 2 must name the HKSJ adjustment the page applied');
  assert.match(sec, /max\(1,/, 'section 2 must apply the page\'s HKSJ scaling to the R SE');
});
test('E7 review R: fixed effect + HKSJ: every comparison MATCHes and R\'s SE is metafor\'s knha SE', { skip: R_SKIP }, () => {
  const p = feHksj();
  const se = p.run('APP.results.pooled.se');
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'e7fe-')), 'help_r_code.R');
  fs.writeFileSync(f, handedOut(p));
  const out = spawnSync(RSCRIPT, ['--vanilla', f], { encoding: 'utf8', timeout: 600000 });
  const txt = (out.stdout || '') + (out.stderr || '');
  assert.equal(out.status, 0, 'Rscript exit ' + out.status + '\n' + txt.slice(-3000));
  const lines = txt.split(/\r?\n/).filter(l => /\b(MATCH|MISMATCH)\s*$/.test(l));
  assert.deepEqual(lines.filter(l => /MISMATCH\s*$/.test(l)), [], 'mismatches');
  assert.ok(lines.some(l => /^Analysis SE\b.*MATCH\s*$/.test(l)), 'Analysis SE compared');
  // independent of the script: metafor's own Knapp-Hartung SE for the same FE fit
  const st = p.run('APP.results.studies.map(function(s){return [s.effect, s.variance];})');
  const g = path.join(path.dirname(f), 'knha.R');
  fs.writeFileSync(g, `suppressPackageStartupMessages(library(metafor))
cat(sprintf("%.15g\n", rma(yi = c(${st.map(s => s[0]).join(',')}), vi = c(${st.map(s => s[1]).join(',')}), method = "FE", test = "knha")$se))
`);
  const k = spawnSync(RSCRIPT, ['--vanilla', g], { encoding: 'utf8', timeout: 600000 });
  const knha = Number((k.stdout || '').trim());
  assert.ok(Math.abs(knha - se) <= 1e-12, `page FE+HKSJ SE ${se} vs metafor knha ${knha}`);
});
