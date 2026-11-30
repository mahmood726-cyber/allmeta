'use strict';
// Expose existing closure functions for Node-only regression checks; no engine substitutions.
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const filename = path.join(__dirname, 'p61_page.cjs');
const source = fs.readFileSync(filename, 'utf8').replace('state, fitModel, predictModel, residualTau2:',
  'state, fitModel, predictModel, parseCSV, parseRows, mapHeaders, computeDataSignature, computeBootstrapKey, computeStats, computeWeightedStats, getSettingsSnapshot, applySettings, exportJson, runBootstrap, updateAnalysis, computeTau2ByTreatment, residualTau2:');
const harness = new Module(filename, module);
harness.filename = filename;
harness.paths = module.paths;
harness._compile(source.replace("let code = fs.readFileSync(f, 'utf8');", "let code = fs.readFileSync(f, 'utf8'); if (path.basename(f) === 'app.js' && module.__app) code = module.__app;"), filename);
exports.load = (app) => { harness.__app = app; return harness.exports.loadPage(path.resolve(__dirname, '..')); };
