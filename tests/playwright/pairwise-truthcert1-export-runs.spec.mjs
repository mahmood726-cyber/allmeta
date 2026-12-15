import { test, expect } from '@playwright/test';
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

// Requirement (review of #926, round 2): the R and Python scripts on the Code tab of TruthCert Pairwise Pro (Truthcert1
// production; the tab is written by updateCodePanel in the page) run for every measure (MD, SMD, RD, OR, RR, HR, PLO,
// PAS, PFT) and print the page's pooled result: R with metafor on the scale the page shows, Python (DerSimonian-Laird,
// z interval) on the analysis scale and, for a proportion, as the proportion. Defect guarded: the Python export of a
// difference wrote np.identity(...) and of a proportion np.bt(...), which do not exist, and both scripts printed only
// the analysis scale (a log odds ratio, a logit proportion).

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
// The numbers a script printed; a value of the page is found when one of them is within rounding to 4 decimals.
const numbers = t => (t.match(/-?\d+\.\d+(?:e-?\d+)?/g) || []).map(Number);
const printed = (out, x) => numbers(out).some(v => Math.abs(v - x) <= 5.01e-5);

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
      const want = py ? [g.theta, ...g.ci, ...(PROPORTION.has(g.measure) ? g.shown : [])] : g.shown;
      const miss = want.filter(x => !printed(out.stdout, x));
      if (miss.length) fails.push(`${ctx}: the page's ${miss.map(x => x.toFixed(4)).join(', ')} not printed`);
    }
  }
  expect(fails).toEqual([]);
  if (!R) test.info().annotations.push({ type: 'skip', description: 'R with metafor not found: the R exports were NOT run' });
  if (!PY) test.info().annotations.push({ type: 'skip', description: 'Python not found: the Python exports were NOT run' });
}

test('Truthcert1 production: every exported R and Python script runs and prints the page\'s result', async ({ page }) => {
  test.setTimeout(1800000);
  await checkBuild(page, '/Truthcert1/TruthCert-PairwisePro-v1.0-production.html');
});
