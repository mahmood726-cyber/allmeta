import { test, expect } from '@playwright/test';
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

// Requirement (review of #906, round 2): every exported script of every Pairwise AI build runs, for every measure
// (MD, SMD, RD, OR, RR, HR, PLO, PAS, PFT), and prints the page's pooled result. The R main script and the R
// forest-plot options (run after it, in the same session) are run in R with metafor, and the Python script in Python;
// each must exit 0 and print the page's pooled value and 95% CI (R: on the scale the page shows; Python, which computes
// DerSimonian-Laird with a z interval: on the analysis scale, and a proportion also as the proportion).
// Defects guarded: the R of the app.js builds and the older builds began with install.packages() without a mirror, so
// it stopped at its first line, and printed exp() of every measure; the Python wrote np.identity(...) for a difference
// and np.bt(...) for a proportion, which do not exist, or printed only the analysis scale. Stata is not run (no Stata
// here); its data block is checked.

// Every measure: a demo of its data type. DerSimonian-Laird with a z interval, the method the Python export computes.
const PLAN = [['OR', 'SGLT2_ACM'], ['RR', 'SGLT2_ACM'], ['RD', 'SGLT2_ACM'], ['MD', 'BP_REDUCTION'], ['SMD', 'BP_REDUCTION'],
  ['HR', 'SGLT2_HR'], ['PLO', 'MORTALITY_RATE'], ['PAS', 'MORTALITY_RATE'], ['PFT', 'MORTALITY_RATE']];
const PROPORTION = new Set(['PLO', 'PAS', 'PFT']);

function rscript() {
  for (const c of [process.env.RSCRIPT, 'C:/Program Files/R/R-4.6.0/bin/Rscript.exe', 'Rscript']) {
    if (!c) continue;
    const r = spawnSync(c, ['-e', 'library(metafor)'], { encoding: 'utf8' });
    if (r.status === 0) return c;
  }
  return null;
}
function python() {
  for (const c of [process.env.PYTHON, 'python', 'python3']) {
    if (!c) continue;
    const r = spawnSync(c, ['-c', 'import numpy, scipy, matplotlib'], { encoding: 'utf8' });
    if (r.status === 0) return c;
  }
  return null;
}
function runScript(cmd, args, code, ext) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-export-'));
  try {
    const f = path.join(dir, 's' + ext);
    fs.writeFileSync(f, code, 'utf8');
    return spawnSync(cmd, [...args, f], { cwd: dir, encoding: 'utf8', timeout: 300000,
      env: { ...process.env, MPLBACKEND: 'Agg', PYTHONIOENCODING: 'utf-8' } });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
// The pooled estimate and 95% CI a script printed, read from its labelled lines (review of #906, round 3: matching a
// number anywhere in the output could match a heterogeneity statistic or a regression line). null when a line is missing.
//   R:      "<label>: est" then "95% CI: lo - hi" (on the same line or the next), label = the measure, or Proportion
//   Python: "Effect: θ" or "Pooled effect: θ", then "95% CI: [lo, hi]", on the analysis scale; a proportion also as
//           "Effect: θ (proportion p)" + "95% CI (proportion): [lo, hi]", or "Proportion: p  95% CI: lo - hi"
const NUM = '(-?\\d+(?:\\.\\d+)?(?:e[-+]?\\d+)?)';
const label = m => PROPORTION.has(m) ? 'Proportion' : m;
function rResult(out, m) {
  const x = new RegExp(`^${label(m)}:\\s+${NUM}\\s*(?:95% CI:\\s+${NUM}\\s+-\\s+${NUM})?\\s*(?:\\n\\s*95% CI:\\s+${NUM}\\s+-\\s+${NUM})?`, 'm').exec(out);
  return x && (x[2] !== undefined ? [x[1], x[2], x[3]] : x[4] !== undefined ? [x[1], x[4], x[5]] : null)?.map(Number) || null;
}
function pyResult(out, m) {
  const e = new RegExp(`^(?:Pooled effect|Effect):\\s+${NUM}`, 'm').exec(out), ci = new RegExp(`^95% CI:\\s+\\[${NUM},\\s*${NUM}\\]`, 'm').exec(out);
  const analysis = e && ci ? [e[1], ci[1], ci[2]].map(Number) : null;
  if (!PROPORTION.has(m)) return { analysis };
  const p1 = new RegExp(`^Effect:\\s+${NUM}\\s+\\(proportion\\s+${NUM}\\)`, 'm').exec(out),
    c1 = new RegExp(`^95% CI \\(proportion\\):\\s+\\[${NUM},\\s*${NUM}\\]`, 'm').exec(out),
    p2 = new RegExp(`^Proportion:\\s+${NUM}\\s+95% CI:\\s+${NUM}\\s+-\\s+${NUM}`, 'm').exec(out);
  return { analysis, shown: p1 && c1 ? [p1[2], c1[1], c1[2]].map(Number) : p2 ? [p2[1], p2[2], p2[3]].map(Number) : null };
}
// a printed value matches the page's within rounding to 4 decimals
const same = (got, want) => got && got.length === want.length && got.every((v, i) => Math.abs(v - want[i]) <= 5.01e-5);
const show = v => v ? v.map(x => x.toFixed(4)).join(', ') : 'no labelled estimate and 95% CI';

async function pageRun(page, m, demo) {
  await page.evaluate(d => loadDemoDataset(d), demo);
  await page.waitForTimeout(300);
  return page.evaluate(async m => {
    const w = ms => new Promise(r => setTimeout(r, ms));
    AppState.settings.effectMeasure = m; AppState.settings.tau2Method = 'DL'; AppState.settings.hksj = false;
    const sel = document.getElementById('effectMeasureSelect') || document.getElementById('measureSelect'); if (sel) sel.value = m;
    const t = document.getElementById('tau2MethodSelect'); if (t) t.value = 'DL';
    const h = document.getElementById('hksjCheckbox'); if (h) h.checked = false;
    const prev = AppState.results; runAnalysis();
    for (let i = 0; i < 300 && (!AppState.results || AppState.results === prev || !AppState.results.pooled); i++) await w(100);
    await w(800);
    const e = AppState.results;
    if (typeof updateCodePanel === 'function') updateCodePanel(); else renderCodePanel(e);
    const codes = {};
    for (const id of ['rCode', 'rForestCode', 'pythonCode', 'stataCode']) { const el = document.getElementById(id); if (el) codes[id] = el.textContent; }
    if (!codes.rCode) { const pre = [...document.querySelectorAll('#panel-code pre')]; codes.rCode = pre[0] && pre[0].textContent; codes.pythonCode = pre[1] && pre[1].textContent; }
    const bt = x => pwBack(e.measure, x);
    return { measure: e.measure, hksj: !!e.hksj && AppState.settings.hksj, k: e.studies.length, theta: e.pooled.theta, ci: [e.pooled.ci_lower, e.pooled.ci_upper],
      shown: [e.pooled.theta, e.pooled.ci_lower, e.pooled.ci_upper].map(bt), codes };
  }, m);
}

// Run every export of one build for every measure and compare what it prints with the page.
async function checkBuild(page, PATH) {
  const errors = [];
  await page.addInitScript(() => localStorage.setItem('truthcert_visited', 'true'));
  page.on('pageerror', e => errors.push(String(e)));
  page.on('dialog', d => d.dismiss());
  await page.goto(PATH, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof loadDemoDataset === 'function' && typeof runAnalysis === 'function');
  const runs = [];
  for (const [m, demo] of PLAN) {
    const g = await pageRun(page, m, demo);
    expect(g.measure, `${m} was run`).toBe(m);
    expect(g.hksj).toBe(false);
    expect(g.codes.rCode, `${m}: no R code`).toBeTruthy();
    expect(g.codes.pythonCode, `${m}: no Python code`).toBeTruthy();
    // what each language would have no definition for (review of #926, round 2: np.identity, np.bt)
    expect(g.codes.pythonCode, `${m} Python`).not.toMatch(/np\.(identity|bt)\(|\bidentity\(/);
    // an install line that runs (a comment that names the package is fine): it stopped the script without a CRAN mirror
    expect(g.codes.rCode, `${m} R`).not.toMatch(/^[^#\n]*install\.packages\(/m);
    if (g.codes.stataCode) {
      // Stata is not run here (no Stata); its data block must have one line per study and no R or Python in it
      expect(g.codes.stataCode).toMatch(/meta set yi sei/);
      expect(g.codes.stataCode).not.toMatch(/\bbt\(|np\.|identity\(|<-/);
      const rows = g.codes.stataCode.split('input str40 study float yi float sei\n')[1].split('\nend')[0].trim().split('\n');
      expect(rows.length).toBe(g.k);
    }
    runs.push(g);
  }
  expect(errors, 'page errors').toEqual([]);
  const R = rscript(), PY = python();
  test.skip(!R && !PY, 'Neither R with metafor nor Python with numpy/scipy/matplotlib was found: the exported scripts were NOT run');
  const fails = [];
  for (const g of runs) {
    const scripts = [];
    if (R) scripts.push(['R', g.codes.rCode]);
    // the forest-plot options are run after the main script, in the same session, as the page says
    if (R && g.codes.rForestCode) scripts.push(['R forest options', g.codes.rCode + '\n' + g.codes.rForestCode]);
    if (PY) scripts.push(['Python', g.codes.pythonCode]);
    for (const [lang, code] of scripts) {
      const py = lang === 'Python', out = py ? runScript(PY, ['-I'], code, '.py') : runScript(R, ['--vanilla'], code, '.R');
      const ctx = `${g.measure} ${lang}`;
      if (out.status !== 0) { fails.push(`${ctx}: exit ${out.status}: ${(out.stderr || '').slice(-600)}`); continue; }
      // R prints the pooled value and CI as the page shows them; Python (DerSimonian-Laird, z) prints them on the
      // analysis scale, and a proportion also as the proportion
      const checks = [];
      if (!py) checks.push(['', rResult(out.stdout, g.measure), g.shown]);
      else {
        const p = pyResult(out.stdout, g.measure);
        checks.push(['analysis scale ', p.analysis, [g.theta, ...g.ci]]);
        if (PROPORTION.has(g.measure)) checks.push(['proportion ', p.shown, g.shown]);
      }
      for (const [what, got, want] of checks)
        if (!same(got, want)) fails.push(`${ctx}: ${what}printed ${show(got)}; the page's is ${show(want)}`);
    }
  }
  expect(fails).toEqual([]);
  if (!R) test.info().annotations.push({ type: 'skip', description: 'R with metafor not found: the R exports were NOT run' });
  if (!PY) test.info().annotations.push({ type: 'skip', description: 'Python not found: the Python exports were NOT run' });
}

const P = '/Pairwiseai/', B = 'TruthCert-PairwisePro-v1.0-';
const BUILDS = [`${B}bundle.html`, `${B}fast.html`, `${B}dist.html`, `${B}min.html`, `${B}optimized.html`,
  'pairwise-pro-v2_2_evalue (5).html', 'e156-submission/assets/Main screen.html'];
for (const b of BUILDS) {
  test(`${b}: every exported R and Python script runs and prints the page's result`, async ({ page }) => {
    test.setTimeout(1800000);
    await checkBuild(page, P + encodeURI(b));
  });
}

// Review of #906, round 8: with HKSJ on, every interval the exports print or plot is the one metafor gives for the
// page's model (DerSimonian-Laird, test = "adhoc"). Defects guarded: the leave-one-out forest drew estimate +/- 1.96 se
// (Codex: three studies of 10/100 as PFT drew 6.1-14.6% where leave1out() gives 0-49.1%); the Python printed a z
// interval; the meta forest of the forest options used REML with a z interval; the Code tab of the e156-submission
// bundle, dist and min fitted rma(method = "REML") with a z test whatever was chosen.
// How it is checked: each R script (the Code tab's, and the full generateRCode one with its forest options) runs with
// graphics::segments and graphics::polygon traced while a forest() or addpoly() call is drawing. Every horizontal line
// and every diamond drawn must be an interval of the model: a study's 95% CI, res's CI, pred, a leave1out() or cumul()
// CI, on the analysis scale or back-transformed (bt, bts, btl, btc). The meta forest's random-effects CI must equal
// res's. The printed pooled CI (R and Python) must equal the page's HKSJ CI.
const HK_CASES = [
  // Codex's case. Three identical studies: Egger's regression (section 5) cannot be fitted, so the script stops there;
  // sections 1 to 3 (the model, the printed CI and the forest plots) and the forest options are run.
  { what: 'PFT 10/100 x3, DL, HKSJ', demo: 'MORTALITY_RATE', measure: 'PFT', cut: true,
    rows: [1, 2, 3].map(i => ({ name: `S${i}`, events: 10, n: 100 })) },
  { what: 'PFT 10/100, 12/90, 30/150, DL, HKSJ', demo: 'MORTALITY_RATE', measure: 'PFT',
    rows: [[10, 100], [12, 90], [30, 150]].map(([x, n], i) => ({ name: `S${i + 1}`, events: x, n })) },
  { what: 'OR, DL, HKSJ', demo: 'SGLT2_ACM', measure: 'OR',
    // trials of different sizes: Peters' test (section 5) cannot be fitted when every trial has the same n
    rows: [[30, 100, 32, 100], [28, 120, 30, 110], [35, 150, 33, 140], [25, 90, 30, 95]].map(([a, b, c, d], i) =>
      ({ name: `S${i + 1}`, events_t: a, n_t: b, events_c: c, n_c: d })) },
];
const HK_PRELUDE = `.ivs <- list(); .lims <- list(); .inf <- 0; .fid <- 0
.rec <- function(lo, hi, poly = FALSE) for (i in seq_along(lo)) if (is.finite(lo[i]) && is.finite(hi[i]) && lo[i] != hi[i])
  .GlobalEnv$.ivs[[length(.GlobalEnv$.ivs) + 1]] <- c(sort(c(lo[i], hi[i])), .GlobalEnv$.fid, poly)
invisible(trace(graphics::segments, quote(if (.GlobalEnv$.inf > 0) { n <- max(length(x0), length(y0), length(x1), length(y1))
  a <- rep_len(x0, n); b <- rep_len(if (is.null(x1)) x0 else x1, n); h <- rep_len(y0, n) == rep_len(if (is.null(y1)) y0 else y1, n)
  .GlobalEnv$.rec(a[h], b[h]) }), print = FALSE, where = asNamespace("graphics")))
invisible(trace(graphics::polygon, quote(if (.GlobalEnv$.inf > 0) .GlobalEnv$.rec(min(x), max(x), TRUE)), print = FALSE, where = asNamespace("graphics")))
# the axis of each forest: a row's CI is cut at its limits (and an arrow drawn there) when it runs past them
invisible(trace(graphics::axis, quote(if (.GlobalEnv$.inf > 0 && side == 1 && !is.null(at)) .GlobalEnv$.lims[[as.character(.GlobalEnv$.fid)]] <- range(at)),
  print = FALSE, where = asNamespace("graphics")))
.wrap <- function(f, new = FALSE) function(...) { if (new) .GlobalEnv$.fid <- .GlobalEnv$.fid + 1
  .GlobalEnv$.inf <- .GlobalEnv$.inf + 1; on.exit(.GlobalEnv$.inf <- .GlobalEnv$.inf - 1); f(...) }
forest <- function(x, ...) if (inherits(x, "meta")) meta::forest(x, ...) else if (is.data.frame(x)) forestploter::forest(x, ...) else .wrap(metafor::forest, TRUE)(x, ...)
addpoly <- .wrap(function(...) metafor::addpoly(...))
`;
const HK_EPILOGUE = `
if (!exists("sei")) sei <- sqrt(vi)
.al <- list()
.add <- function(lo, hi, fs = "bt") { .al[[length(.al) + 1]] <<- cbind(lo, hi)
  for (f in fs) if (exists(f) && is.function(get(f))) .al[[length(.al) + 1]] <<- cbind(get(f)(lo), get(f)(hi)) }
z <- qnorm(0.975)
.add(yi - z * sei, yi + z * sei, c("bt", "bts")); .add(yi - 1.96 * sei, yi + 1.96 * sei, c("bt", "bts"))
.add(res$ci.lb, res$ci.ub)
if (exists("pred")) .add(pred$pi.lb, pred$pi.ub)
.l <- leave1out(res); .add(.l$ci.lb, .l$ci.ub, c("bt", "btl"))
.c <- cumul(res); .add(.c$ci.lb, .c$ci.ub, c("bt", "btc"))
.A <- do.call(rbind, .al); .A <- t(apply(.A, 1, sort))
.near <- function(a, b) abs(a - b) <= 1e-7 * (1 + abs(b))
for (r in .ivs) {
  L <- .lims[[as.character(r[3])]]; lim <- function(d) !is.null(L) && any(.near(d, L))
  # the arrow drawn where a CI runs past the axis
  if (r[4] == 1 && (lim(r[1]) || lim(r[2])) && !is.null(L) && r[2] - r[1] < 0.05 * diff(L)) next
  ok <- (.near(r[1], .A[, 1]) | (lim(r[1]) & .A[, 1] < r[1])) & (.near(r[2], .A[, 2]) | (lim(r[2]) & .A[, 2] > r[2]))
  if (!any(ok)) cat("UNMATCHED", format(r[1:2], digits = 15), "in forest", r[3], "axis", format(L, digits = 6), "\\n")
}
cat("DRAWN", length(.ivs), "\\n")
cat("TEST", res$test, "\\n")
if (exists("m") && inherits(m, "meta")) cat("META", format(c(m$lower.random, m$upper.random, res$ci.lb, res$ci.ub), digits = 15), "\\n")
`;

async function hkRun(page, c) {
  await page.evaluate(d => loadDemoDataset(d), c.demo);
  await page.waitForTimeout(300);
  return page.evaluate(async c => {
    const w = ms => new Promise(r => setTimeout(r, ms));
    document.getElementById('studyTableBody').innerHTML = '';
    c.rows.forEach(r => addStudyRow(r));
    updateDataSummary();
    AppState.settings.effectMeasure = c.measure; AppState.settings.tau2Method = 'DL'; AppState.settings.hksj = true;
    const sel = document.getElementById('effectMeasureSelect') || document.getElementById('measureSelect'); if (sel) sel.value = c.measure;
    const t = document.getElementById('tau2MethodSelect'); if (t) t.value = 'DL';
    const h = document.getElementById('hksjCheckbox'); if (h) h.checked = true;
    const prev = AppState.results; runAnalysis();
    for (let i = 0; i < 300 && (!AppState.results || AppState.results === prev || !AppState.results.pooled); i++) await w(100);
    await w(800);
    const e = AppState.results;
    if (typeof updateCodePanel === 'function') updateCodePanel(); else renderCodePanel(e);
    const tab = {};
    for (const id of ['rCode', 'rForestCode', 'pythonCode']) { const el = document.getElementById(id); if (el) tab[id] = el.textContent; }
    if (!tab.rCode) { const pre = [...document.querySelectorAll('#panel-code pre')]; tab.rCode = pre[0] && pre[0].textContent; tab.pythonCode = pre[1] && pre[1].textContent; }
    const full = { rCode: pwExportCode(generateRCode(e, { method: 'DL', hksj: true }), e.measure, e),
      rForestCode: pwExportCode(generateRCodeForestOptions(e), e.measure, e), pythonCode: pwExportCode(generatePythonCode(e), e.measure, e) };
    const bt = x => pwBack(e.measure, x);
    return { measure: e.measure, k: e.studies.length, hksj: !!e.hksj, ci: [e.hksj.ci_lower, e.hksj.ci_upper],
      theta: e.pooled.theta, shown: [e.pooled.theta, e.hksj.ci_lower, e.hksj.ci_upper].map(bt), tab, full };
  }, c);
}

const HK_BUILDS = [...BUILDS, 'e156-submission/assets/TruthCert-PairwisePro-v1.0-bundle.html', 'e156-submission/assets/TruthCert-PairwisePro-v1.0-dist.html',
  'e156-submission/assets/TruthCert-PairwisePro-v1.0-min.html', 'e156-submission/assets/TruthCert-PairwisePro-v1.0-optimized.html',
  'e156-submission/assets/pairwise-pro-v2_2_evalue (5).html'];
for (const b of HK_BUILDS) {
  test(`${b}: with HKSJ on, every interval the exports print or plot is metafor's`, async ({ page }) => {
    test.setTimeout(1800000);
    const R = rscript(), PY = python();
    test.skip(!R, 'R with metafor was not found: the exported R was NOT run');
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('dialog', d => d.dismiss());
    await page.addInitScript(() => localStorage.setItem('truthcert_visited', 'true'));
    await page.goto(P + encodeURI(b), { waitUntil: 'load' });
    await page.waitForFunction(() => typeof loadDemoDataset === 'function' && typeof runAnalysis === 'function');
    const fails = [];
    for (const c of HK_CASES) {
      const g = await hkRun(page, c);
      expect([g.measure, g.k, g.hksj], c.what).toEqual([c.measure, c.rows.length, true]);
      const scripts = [['Code tab R', g.tab.rCode + (g.tab.rForestCode ? '\n#####FOREST\n' + g.tab.rForestCode : '')]];
      if (g.full.rCode !== g.tab.rCode) scripts.push(['full R', g.full.rCode + '\n#####FOREST\n' + g.full.rForestCode]);
      const cut = x => c.cut ? x.split(/# SECTION 4: HETEROGENEITY|# Funnel plot/)[0] : x;
      for (const [lang, code] of scripts) {
        const out = runScript(R, ['--vanilla'], HK_PRELUDE + code.split('\n#####FOREST\n').map(cut).join('\n') + HK_EPILOGUE, '.R'), ctx = `${c.what} ${lang}`;
        if (out.status !== 0) { fails.push(`${ctx}: exit ${out.status}: ${(out.stderr || '').slice(-800)}`); continue; }
        const o = out.stdout;
        if (!/^TEST adhoc/m.test(o)) fails.push(`${ctx}: the model was not fitted with test = "adhoc"`);
        const drawn = Number((/^DRAWN (\d+)/m.exec(o) || [])[1]);
        if (!(drawn >= c.rows.length + 1)) fails.push(`${ctx}: ${drawn} intervals drawn`);
        for (const u of o.match(/^UNMATCHED .*/gm) || []) fails.push(`${ctx}: drew an interval that is not the model's: ${u}`);
        const meta = /^META (\S+) (\S+) (\S+) (\S+)/m.exec(o);
        if (meta && !(Math.abs(meta[1] - meta[3]) < 1e-8 && Math.abs(meta[2] - meta[4]) < 1e-8)) fails.push(`${ctx}: meta forest CI ${meta[1]}, ${meta[2]}; res ${meta[3]}, ${meta[4]}`);
        if (!same(rResult(o, g.measure), g.shown)) fails.push(`${ctx}: printed ${show(rResult(o, g.measure))}; the page's is ${show(g.shown)}`);
      }
      if (!PY) continue;
      for (const [lang, code] of [['Code tab Python', g.tab.pythonCode], ['full Python', g.full.pythonCode]].filter((x, i, a) => i === 0 || x[1] !== a[0][1])) {
        const out = runScript(PY, ['-I'], code, '.py'), ctx = `${c.what} ${lang}`;
        if (out.status !== 0) { fails.push(`${ctx}: exit ${out.status}: ${(out.stderr || '').slice(-600)}`); continue; }
        const p = pyResult(out.stdout, g.measure);
        if (!same(p.analysis, [g.theta, ...g.ci])) fails.push(`${ctx}: printed ${show(p.analysis)}; the page's is ${show([g.theta, ...g.ci])}`);
        if (PROPORTION.has(g.measure) && !same(p.shown, g.shown)) fails.push(`${ctx}: proportion ${show(p.shown)}; the page's is ${show(g.shown)}`);
      }
    }
    expect(fails).toEqual([]);
    expect(errors, 'page errors').toEqual([]);
  });
}
