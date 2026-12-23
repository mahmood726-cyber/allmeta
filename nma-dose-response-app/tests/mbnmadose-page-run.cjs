'use strict';
// Runs the page's own engine (p61_page.cjs) on a CSV and returns, per agent and observed dose, the contrast
// predictModel(fit_agent, dose) - predictModel(fit_Placebo, 0), plus the selected FP powers. No statistics here.
const path = require('node:path');
const { loadPage } = require('./p61_page.cjs');
const PAGE = path.resolve(__dirname, '..');
async function runPage(csv, model) {
  const p = await loadPage(PAGE); const d = p.document;
  d.getElementById('csvInput').value = csv;
  d.getElementById('modelSelect').value = model;
  d.getElementById('baselineToggle').checked = false;
  d.getElementById('randomEffectsToggle').checked = false;
  d.getElementById('multiArmToggle').checked = false;
  d.getElementById('referenceSelect').value = 'Placebo';
  d.getElementById('targetDose').value = '20';
  d.getElementById('parseCsv').click();
  const api = p.ctx.__p61; const fits = api.state.fits;
  const plc = fits.Placebo ? api.predictModel(fits.Placebo, 0) : 0;
  const contrast = {}; const powers = {}; const emaxPar = {};
  for (const a of Object.keys(fits)) {
    if (a === 'Placebo') continue;
    const doses = [...new Set(api.state.data.filter(r => r.treatment === a && r.dose > 0).map(r => r.dose))].sort((x, y) => x - y);
    contrast[a] = {}; doses.forEach(x => { contrast[a][String(x)] = api.predictModel(fits[a], x) - plc; });
    powers[a] = fits[a].powers || null;
    if (model === 'emax') emaxPar[a] = { emax: fits[a].emax, ed50: fits[a].ed50 };
  }
  const rows = api.state.rawData.map(r => ({ study: r.study, treatment: r.treatment, dose: r.dose, effect: r.effect, se: r.se }));
  return { contrast, powers, emaxPar, rows, errors: p.consoleErrors, placeboFit: fits.Placebo ? { model: fits.Placebo.model, betas: fits.Placebo.betas, powers: fits.Placebo.powers } : null, jointSolved: undefined };
}
module.exports = { runPage };
