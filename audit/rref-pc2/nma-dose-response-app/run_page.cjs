// Runs the nma-dose-response-app engine (page scripts in a Node vm, tests/p61_page.cjs) on every data/*.csv:
//   scope "network": the whole network; scope "agent:<a>": only studies containing agent a, keeping only its arms + Placebo arms.
// Models: log_linear, emax (fixed effect, no free baseline, as the page's own engine tests). Writes page_results.json.
//   node audit/rref-pc2/nma-dose-response-app/run_page.cjs
'use strict';
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..', '..', '..');
const { loadPage } = require(path.join(root, 'nma-dose-response-app', 'tests', 'p61_page.cjs'));
const PAGE = path.join(root, 'nma-dose-response-app');
const dataDir = path.join(__dirname, 'data');
const parse = t => { const L = t.trim().split(/\r?\n/); const h = L.shift().split(','); return L.map(l => { const c = l.split(','); const o = {}; h.forEach((k, i) => { o[k] = c[i]; }); o.dose = +o.dose; o.effect = +o.effect; o.se = +o.se; return o; }); };
const toCsv = rows => 'study,treatment,dose,effect,se\n' + rows.map(r => [r.study, r.treatment, r.dose, r.effect, r.se].join(',')).join('\n');
async function fit(csv, model) {
  const p = await loadPage(PAGE); const d = p.document;
  d.getElementById('csvInput').value = csv; d.getElementById('modelSelect').value = model;
  d.getElementById('baselineToggle').checked = false; d.getElementById('randomEffectsToggle').checked = false;
  d.getElementById('multiArmToggle').checked = false; d.getElementById('referenceSelect').value = 'Placebo'; d.getElementById('targetDose').value = '20';
  d.getElementById('parseCsv').click();
  const api = p.ctx.__p61, s = api.state;
  const fits = {}, pred = {};
  for (const [t, f] of Object.entries(s.fits || {})) {
    if (!f) continue;
    const keep = {}; for (const k of ['e0', 'slope', 'shift', 'emax', 'ed50', 'hill', 'converged', 'model']) if (f[k] !== undefined) keep[k] = f[k];
    fits[t] = keep;
    const doses = [...new Set(s.data.filter(r => r.treatment === t).map(r => r.dose))].sort((a, b) => a - b);
    pred[t] = doses.map(x => { let v = null; try { v = api.predictModel(f, x); } catch (e) { v = null; } return [x, Number.isFinite(v) ? v : null]; });
  }
  return { fits, pred, nRows: s.data.length, nStudies: new Set(s.data.map(r => r.study)).size, warnings: (s.validation && s.validation.warnings) || [], summary: s.validation && s.validation.summary };
}
(async () => {
  const out = { engine: 'nma-dose-response-app/app.js via tests/p61_page.cjs', runs: [] };
  for (const f of fs.readdirSync(dataDir).filter(x => x.endsWith('.csv')).sort()) {
    const name = f.replace(/\.csv$/, ''); const rows = parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));
    const agents = [...new Set(rows.map(r => r.treatment))].filter(t => t !== 'Placebo');
    for (const model of ['log_linear', 'emax']) {
      try { out.runs.push({ dataset: name, model, scope: 'network', ...(await fit(toCsv(rows), model)) }); }
      catch (e) { out.runs.push({ dataset: name, model, scope: 'network', error: String(e.message || e).slice(0, 300) }); }
      console.log(name, model, 'network');
    }
    for (const a of agents) {
      const studies = new Set(rows.filter(r => r.treatment === a).map(r => r.study));
      const sub = rows.filter(r => studies.has(r.study) && (r.treatment === a || r.treatment === 'Placebo'));
      const cnt = {}; sub.forEach(r => { cnt[r.study] = (cnt[r.study] || 0) + 1; });
      const sub2 = sub.filter(r => cnt[r.study] >= 2);
      for (const model of ['log_linear']) {
        try { out.runs.push({ dataset: name, model, scope: 'agent:' + a, ...(await fit(toCsv(sub2), model)) }); }
        catch (e) { out.runs.push({ dataset: name, model, scope: 'agent:' + a, error: String(e.message || e).slice(0, 300) }); }
      }
    }
  }
  fs.writeFileSync(path.join(__dirname, 'page_results.json'), JSON.stringify(out));
  console.log('runs', out.runs.length, 'errors', out.runs.filter(r => r.error).length);
})();
