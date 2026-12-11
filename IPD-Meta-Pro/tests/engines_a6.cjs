'use strict';
// Three-engine check of the risk-prediction panel (KNOWN_BUGS A6) in Chrome, Firefox and WebKit.
//   node IPD-Meta-Pro/tests/engines_a6.cjs <baseUrl> [playwright-core path]
// Needs a static server for the repository root at <baseUrl>; Firefox and WebKit from PLAYWRIGHT_BROWSERS_PATH.
// In each engine: load the page, put a heterogeneous 5-study binary IPD set into APP.data, run the two-stage
// REML analysis through runAnalysis(), open the panel (showRiskPredictor), enter age 80 and press the panel's
// own button, then require: the shown interval equals exp(APP.results.pi), labelled "95% prediction interval";
// the shown effect equals the pooled OR at age 80 and at age 40; the "not used" note is present. Prints the
// shown interval so it can be compared with R (metafor predict(rma(test = "t"))) on the same per-study data.
const [base, pwPath] = process.argv.slice(2);
const { chromium, firefox, webkit } = require(pwPath || 'playwright-core');
const URL0 = base.replace(/\/+$/, '') + '/IPD-Meta-Pro/ipd-meta-pro.html';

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

// ENGINES=chrome,firefox,webkit (any subset; default all). An unknown name, or a filter that leaves nothing to run,
// exits 2: a run in which no engine executed must not report success.
const KNOWN = ['chrome', 'firefox', 'webkit'];
const wanted = process.env.ENGINES ? process.env.ENGINES.split(',').map(s => s.trim()).filter(Boolean) : KNOWN;
const unknown = wanted.filter(n => !KNOWN.includes(n));
if (unknown.length || !wanted.length) {
  console.error('ENGINES: unknown or empty engine list ' + JSON.stringify(process.env.ENGINES) + '; known: ' + KNOWN.join(','));
  process.exit(2);
}

(async () => {
  let bad = 0, ran = 0;
  for (const [name, bt, opts] of [
    ['chrome', chromium, { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' }],
    ['firefox', firefox, {}], ['webkit', webkit, {}]]) {
    if (!wanted.includes(name)) continue;
    ran++;
    const browser = await bt.launch({ headless: true, timeout: 900000, ...opts });
    const res = { engine: name, version: browser.version(), checks: 0, pass: 0, fails: [] };
    const ok = (c, w) => { res.checks++; if (c) res.pass++; else res.fails.push(w); };
    const page = await browser.newPage();
    page.setDefaultTimeout(900000); page.setDefaultNavigationTimeout(900000);
    page.on('dialog', d => d.dismiss().catch(() => {}));
    await page.goto(URL0);
    await page.waitForFunction(() => typeof runAnalysis === 'function' && typeof IndividualRiskPredictor === 'object');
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
      const pi = APP.results && APP.results.pi, pooled = APP.results && APP.results.pooled;
      const shown = {};
      for (const age of ['80', '40']) {
        document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
        showRiskPredictor();
        document.getElementById('predAge').value = age;
        const btn = [...document.querySelectorAll('.modal-overlay button')].find(b => /predict/i.test(b.textContent) && !/close/i.test(b.className));
        if (btn) btn.click(); else runRiskPrediction();
        shown[age] = document.getElementById('predictionResults').innerText;
      }
      return { pi, mu: pooled && pooled.pooled, tau2: pooled && pooled.tau2,
        studies: APP.results.studies.map(s => [s.effect, s.se]), shown };
    }, hetRows());
    const lo = Math.exp(out.pi.lower).toFixed(2), hi = Math.exp(out.pi.upper).toFixed(2), or = Math.exp(out.mu).toFixed(2);
    for (const age of ['80', '40']) {
      const t = out.shown[age] || '';
      ok(/95% prediction interval/i.test(t), age + ': label');
      ok(t.includes(lo + ' to ' + hi), age + ': interval ' + lo + ' to ' + hi + ' not in "' + t.replace(/\s+/g, ' ').slice(0, 200) + '"');
      ok(t.includes(or), age + ': pooled OR ' + or + ' shown');
      ok(/not used/i.test(t), age + ': not-used note');
    }
    ok(out.tau2 > 0, 'tau2 > 0');
    res.shownInterval = lo + ' to ' + hi; res.exactPI = [Math.exp(out.pi.lower), Math.exp(out.pi.upper)]; res.studies = out.studies;
    await browser.close();
    if (res.fails.length) bad++;
    console.log(JSON.stringify(res));
  }
  if (!ran) { console.error('no engine ran'); process.exit(2); }
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
