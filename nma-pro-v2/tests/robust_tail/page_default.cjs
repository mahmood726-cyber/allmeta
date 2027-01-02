// Default (non-robust) path: FrequentistNMA.analyze on every robust_tail network for FE/DL/REML/ML/PM x HKSJ on/off;
// prints tau2, Q, effects and SEs with full precision so two page versions can be compared byte for byte.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
process.env.__DEFAULT_PATH = '1';
const src = fs.readFileSync(path.join(__dirname, 'page_robust.cjs'), 'utf8').replace("globalThis.__R = RobustTailedNMA;", "globalThis.__R = RobustTailedNMA; globalThis.__F = FrequentistNMA;");
const tmp = path.join(__dirname, '.page_default_tmp.cjs');
fs.writeFileSync(tmp, src.replace(/const nets = [\s\S]*$/, `const F = vm.runInContext('__F', ctx);
const nets = JSON.parse(fs.readFileSync(path.join(__dirname, 'networks.json'), 'utf8')); const out = {};
for (const net of nets) for (const est of ['FE','DL','REML','ML','PM']) for (const sc of ['none','hksj']) {
  const r = F.analyze(rows(net), { reference: net.reference, effectMeasure: 'MD', estimator: est, smallStudyCorrection: sc, predictionIntervals: false });
  out[net.id + '|' + est + '|' + sc] = { tau2: r.tau2, effects: r.effects.effects };
}
process.stdout.write(JSON.stringify(out));`));
try { process.stdout.write(require('child_process').execFileSync(process.execPath, [tmp], { maxBuffer: 1 << 28 })); } finally { fs.unlinkSync(tmp); }
