'use strict';
// Three-engine check of Help > "R Validation Code" (KNOWN_BUGS E7) in Chrome, Firefox and WebKit.
//   node IPD-Meta-Pro/tests/engines_e7.cjs <baseUrl> [playwright-core path]
// Needs a static server for the repository root at <baseUrl>; Firefox and WebKit from PLAYWRIGHT_BROWSERS_PATH;
// RSCRIPT (default "Rscript") with metafor to run each engine's script.
// In each engine: load the page, read the static #rValidationCode text, put a heterogeneous 5-study binary IPD set
// into APP.data and run the two-stage REML analysis through runAnalysis(), then open Help > "Verify in R" from the
// Help menu and click the "R Validation Code" tab, and require of the script shown there: no archived metafor 4.8-0
// claim and packageVersion("metafor") reported; no predict() on a z-based rma() fit; MATCH/MISMATCH with a stated
// tolerance; the page's BCG DL PI and the analysis's PI embedded. The shown text is then run in Rscript: every
// comparison must say MATCH and R_PI_CURRENT must equal APP.results.pi to 1e-6.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const [base, pwPath] = process.argv.slice(2);
const { chromium, firefox, webkit } = require(pwPath || 'playwright-core');
const URL0 = base.replace(/\/+$/, '') + '/IPD-Meta-Pro/ipd-meta-pro.html';
const RSCRIPT = process.env.RSCRIPT || 'Rscript';

function hetRows() {
  const spec = { A: [0.15, 0.45], B: [0.30, 0.30], C: [0.10, 0.50], D: [0.40, 0.25], E: [0.20, 0.40] };
  const out = [];
  for (const [study, [p1, p0]] of Object.entries(spec))
    for (let i = 0; i < 40; i++) {
      const treatment = i % 2, j = Math.floor(i / 2), prob = treatment ? p1 : p0;
      out.push({ study, treatment, event: j < Math.round(prob * 20) ? 1 : 0, time: 1 + i, cov: i / 10 });
    }
  return out;
}
const embedded = (s, x) => (s.match(/-?\d+\.\d+(?:e[-+]?\d+)?/gi) || []).map(Number).some(n => Math.abs(n - x) <= 1e-14 * Math.max(1, Math.abs(x)));
function zBasedPredict(s) {
  for (const m of s.matchAll(/predict\(\s*([A-Za-z_.][\w.]*)/g)) {
    const def = s.match(new RegExp('(^|\\n)\\s*' + m[1].replace(/\./g, '\\.') + '\\s*<-\\s*rma\\(([^\\n]*)'));
    if (!def || !/test\s*=\s*"(t|knha)"/.test(def[2])) return m[0];
  }
  return null;
}

(async () => {
  let bad = 0;
  for (const [name, bt, opts] of [
    ['chrome', chromium, { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' }],
    ['firefox', firefox, {}], ['webkit', webkit, {}]]) {
    if (process.env.ENGINES && !process.env.ENGINES.split(',').includes(name)) continue;
    const browser = await bt.launch({ headless: true, timeout: 900000, ...opts });
    const res = { engine: name, version: browser.version(), checks: 0, pass: 0, fails: [] };
    const ok = (c, w) => { res.checks++; if (c) res.pass++; else res.fails.push(w); };
    const page = await browser.newPage();
    page.setDefaultTimeout(900000); page.setDefaultNavigationTimeout(900000);
    page.on('dialog', d => d.dismiss().catch(() => {}));
    await page.goto(URL0);
    await page.waitForFunction(() => typeof runAnalysis === 'function' && typeof ipdBuildRValidationScript === 'function');
    const staticText = await page.evaluate(() => document.getElementById('rValidationCode').textContent);
    ok(/does not compare/i.test(staticText) && !/4\.8-0/.test(staticText), 'static copy says it compares nothing, no 4.8-0');
    const out = await page.evaluate(async (rows) => {
      const setv = (id, v) => { const e = document.getElementById(id); if (!e) return;
        if (e.tagName === 'SELECT' && ![...e.options].some(o => o.value === v)) { const o = document.createElement('option'); o.value = v; o.textContent = v; e.appendChild(o); }
        e.value = v; };
      APP.data = rows; APP.results = null; APP.analysisRunning = false;
      for (const [id, v] of Object.entries({ varStudy: 'study', varTreatment: 'treatment', varTime: 'time', varEvent: 'event',
        outcomeType: 'binary', analysisApproach: 'two-stage', effectMeasure: 'OR', reMethod: 'REML', confLevel: '0.95' })) setv(id, v);
      const h = document.getElementById('useHKSJ'); if (h) h.checked = false;
      await runAnalysis();
      for (let i = 0; i < 600 && APP.analysisRunning; i++) await new Promise(r => setTimeout(r, 100));
      document.querySelectorAll('.modal-overlay.active').forEach(m => m.classList.remove('active'));
      const d = BENCHMARK_DATASETS.bcg.studies, y = d.map(s => s.yi), v = d.map(s => s.sei * s.sei);
      const bpi = MetaAnalysis.predictionInterval(MetaAnalysis.randomEffectsDL(y, v), 0.95);
      return { pi: APP.results.pi, tau2: APP.results.pooled.tau2, bcgPi: [bpi.lower, bpi.upper] };
    }, hetRows());
    // the real UI: Help menu > "Verify in R", then the "R Validation Code" tab
    await page.click('#helpDropdown .dropdown-toggle');
    await page.click('#helpMenuVerifyInR');
    await page.click('#helpTabs .inner-tab:has-text("R Validation Code")');
    ok(await page.isVisible('#rValidationCode'), 'R code tab visible');
    const s = await page.evaluate(() => document.getElementById('rValidationCode').textContent);
    ok(out.tau2 > 0, 'tau2 > 0');
    ok(!/4\.8-0/.test(s) && !/archived/i.test(s), 'no archived 4.8-0 claim');
    ok(/packageVersion\("metafor"\)/.test(s), 'reports packageVersion("metafor")');
    const zp = zBasedPredict(s); ok(zp === null, 'no z-based predict: ' + zp);
    ok(/MISMATCH/.test(s) && /tol\s*<-/.test(s), 'MATCH/MISMATCH with tolerance');
    ok(out.bcgPi.every(x => embedded(s, x)), 'page BCG DL PI embedded');
    ok([out.pi.lower, out.pi.upper].every(x => embedded(s, x)), 'analysis PI embedded');
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'e7-' + name + '-')), 'help_r_code.R');
    fs.writeFileSync(f, s);
    const r = spawnSync(RSCRIPT, ['--vanilla', f], { encoding: 'utf8', timeout: 600000 });
    const txt = (r.stdout || '') + (r.stderr || '');
    const cmp = txt.split(/\r?\n/).filter(l => /\b(MATCH|MISMATCH)\s*$/.test(l));
    ok(r.status === 0 && cmp.length >= 10 && !cmp.some(l => /MISMATCH\s*$/.test(l)), 'Rscript: all comparisons MATCH (' + cmp.length + ', exit ' + r.status + ')');
    const m = txt.match(/^R_PI_CURRENT\s+(\S+)\s+(\S+)/m);
    ok(m && Math.abs(Number(m[1]) - out.pi.lower) <= 1e-6 && Math.abs(Number(m[2]) - out.pi.upper) <= 1e-6, 'R PI equals page PI to 1e-6');
    res.rResult = (txt.match(/RESULT:[^\n]*/) || [''])[0]; res.metafor = (txt.match(/metafor version used by this run:\s*(\S+)/) || [])[1];
    res.pagePI = [out.pi.lower, out.pi.upper]; res.rPI = m ? [Number(m[1]), Number(m[2])] : null;
    await browser.close();
    if (res.fails.length) bad++;
    console.log(JSON.stringify(res));
  }
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
