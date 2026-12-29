const fs = require('node:fs');
const {load} = require('./limitations-helper.cjs');
(async () => {
  const old = fs.readFileSync(0, 'utf8');
  for (const [label, source] of [['main', old], ['repaired', null]]) {
    for (const reference of ['', 'Placebo']) {
      const p = await load(source);
      const d = p.document;
      d.getElementById('csvInput').value = fs.readFileSync(__dirname + '/fixtures/free-baseline-sample.csv', 'utf8');
      d.getElementById('modelSelect').value = 'log_linear';
      d.getElementById('baselineToggle').checked = true;
      d.getElementById('randomEffectsToggle').checked = false;
      d.getElementById('multiArmToggle').checked = false;
      d.getElementById('referenceSelect').value = reference;
      d.getElementById('targetDose').value = '20';
      d.getElementById('parseCsv').click();
      const s = p.ctx._nmaState;
      console.log(JSON.stringify({label,reference:reference || 'None',Q:s.globalQ,df:s.residualDf,stats:s.lastStats.map(x => ({treatment:x.treatment,level:x.e0,target:x.target,auc:x.auc}))}));
    }
  }
})();
