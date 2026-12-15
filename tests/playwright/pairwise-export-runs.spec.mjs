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
