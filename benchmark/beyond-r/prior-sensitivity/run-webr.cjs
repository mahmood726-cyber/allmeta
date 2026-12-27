// Runs reference.R in real WebR (the repo's bundle: base R + metafor) through the bma-tau-priors page and writes reference.json.
// usage (from repo root, with a static server on PORT): PORT=8111 NODE_PATH=/opt/node-tools/node_modules node benchmark/beyond-r/prior-sensitivity/run-webr.cjs
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  await p.goto(`http://localhost:${process.env.PORT || 8111}/bma-tau-priors/index.html`);
  const script = fs.readFileSync(path.join(__dirname, 'reference.R'), 'utf8');
  const r = await p.evaluate(async s => await window.AlmWebR.runR({ script: s, packages: ['metafor'] }), script);
  if (!r.ok) { console.error(r.error); process.exit(1); }
  const cases = r.stdout.split('\n').filter(l => l.startsWith('CASE|')).map(l => { const q = l.split('|'); return { data: q[1], family: q[2], scale: +q[3], mu: q[4], mean: +q[5], sd: Number.isNaN(+q[6]) ? null : +q[6], lo: +q[7], hi: +q[8] }; });
  const tips = r.stdout.split('\n').filter(l => l.startsWith('TIP|')).map(l => { const q = l.split('|'); return { data: q[1], family: q[2], scale: +q[4] }; });
  fs.writeFileSync(path.join(__dirname, 'reference.json'), JSON.stringify({ source: 'real WebR ' + (r.versions && r.versions.webR) + ', metafor ' + (r.versions && r.versions.metafor) + '; base R integrate()/uniroot()', cases, tips }, null, 1));
  console.log(cases.length, 'cases', tips.length, 'tips'); await b.close();
})();
