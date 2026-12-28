const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('../../hub/shared/tests/node_modules/playwright-core');
const root = path.resolve(__dirname, '../..');
(async () => {
  const server = http.createServer((req, res) => {
    let file = path.join(root, decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
    try {
      if (fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      res.setHeader('Content-Type', ({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json'})[path.extname(file)] || 'application/octet-stream');
      res.end(fs.readFileSync(file));
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  process.env.ALM_BASE_URL = base;
  const browser = await chromium.launch({args:['--disable-background-networking','--disable-component-update','--no-first-run']});
  try {
    const context = await browser.newContext({serviceWorkers:'block'});
    await context.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    const page = await context.newPage();
    const response = await page.goto(base + '/HTA/');
    if (await response.text() !== fs.readFileSync(path.join(root,'HTA/index.html'),'utf8')) throw Error('Wrong checkout');
    const refs = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../hunt1/.codex-scratch/hunt1/hta-survival-reference.json')));
    const result = await page.evaluate(refs => {
      const gompertz = refs.gompertz.map(x => {
        const d = new SurvivalDistributions.Gompertz(x.a,x.b);
        return {...x, H:d.cumHazard(x.t), s:d.survival(x.t), h:d.hazard(x.t), density:d.density(x.t)};
      });
      const w = new SurvivalAnalysisEngine().applyHazardRatio(new SurvivalDistributions.Exponential(1),.5,{waning:{startTime:1,endTime:3,pattern:'linear'}});
      return {gompertz, waning:refs.waning.map(x=>({t:x.t,s:w.survival(x.t),hazard:w.hazard(x.t)}))};
    }, refs);
    fs.writeFileSync(path.join(__dirname, process.argv[2] || 'before.json'), JSON.stringify({root,base,...result},null,2));
    console.log(JSON.stringify({base,gompertz:result.gompertz[4],waning:result.waning},null,2));
  } finally { await browser.close(); await new Promise(resolve=>server.close(resolve)); }
})();
