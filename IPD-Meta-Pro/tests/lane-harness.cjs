'use strict';
const path = require('node:path');
const { loadPage } = require('../dev/tests/p60_page_loader.cjs');
function page() {
  const p = loadPage(process.env.IPD_TEST_PAGE || path.join(__dirname, '..', 'ipd-meta-pro.html'));
  p.run('var __notes = []; showNotification = (m,t) => __notes.push([String(m),t]);');
  p.analyse = (rows, type = 'binary') => {
    p.sandbox.__rows = rows;
    p.run('APP.data = __rows; APP.results = null; APP.analysisRunning = false; __notes = [];');
    for (const [id,v] of Object.entries({varStudy:'study', varTreatment:'treatment', varTime:'time', varEvent:'event', outcomeType:type, analysisApproach:'two-stage', effectMeasure:type === 'continuous' ? 'MD' : type === 'survival' ? 'HR' : 'OR', reMethod:'REML', confLevel:'0.95'})) p.document.getElementById(id).value = v;
    p.document.getElementById('useHKSJ').checked = false;
    p.run('runAnalysis()');
    return {results:p.run('APP.results'), notes:p.run('__notes'), running:p.run('APP.analysisRunning')};
  };
  return p;
}
function rows() {
  return ['A','B','C'].flatMap((study,s) => Array.from({length:24},(_,i) => ({study,treatment:i%2,event:Math.floor(i/2)%3 === 0 ? 1 : 0,time:1+i+s,cov:i/10})));
}
module.exports = {page, rows};
