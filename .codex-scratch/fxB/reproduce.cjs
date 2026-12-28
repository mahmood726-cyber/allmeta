const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('../../hub/shared/tests/node_modules/playwright-core');
const root = path.resolve(__dirname, '../..');
const pages = ['Pairwiseai/pairwise-pro-v2_2_evalue (5).html', 'Pairwiseai/e156-submission/assets/pairwise-pro-v2_2_evalue (5).html', 'Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html'];
(async () => {
  const server = http.createServer((req, res) => {
    let file = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
    if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
    try {
      if (fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      const type = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json'}[path.extname(file)];
      const baseline = process.argv.includes('baseline') && pages.slice(0,2).some(p => file === path.join(root,p));
      res.writeHead(200, {'Content-Type': type || 'application/octet-stream'}).end(fs.readFileSync(baseline ? path.join(__dirname,'baseline.html') : file));
    } catch { res.writeHead(404).end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  process.env.ALM_BASE_URL = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless:true, args:['--disable-background-networking','--disable-component-update','--no-first-run']});
  try {
    const context = await browser.newContext({serviceWorkers:'block'});
    await context.route('**/*', route => new URL(route.request().url()).origin === process.env.ALM_BASE_URL ? route.continue() : route.abort());
    const page = await context.newPage(), output = [], errors = [];
    page.on('pageerror', e => errors.push(e.stack));
    for (const file of pages) {
      const response = await page.goto(process.env.ALM_BASE_URL + '/' + file);
      if (!process.argv.includes('baseline') && await response.text() !== fs.readFileSync(path.join(root,file),'utf8')) throw Error('Checkout mismatch');
      const result = await page.evaluate(() => Object.fromEntries(['DL','REML','PM','ML','HS','SJ','HE','EB'].map(method => {
        const tau = estimateTau2([-2,3],[.01,2],method);
        return [method, {tau, pool:calculatePooledEstimate([-2,3],[.01,2],tau.tau2)}];
      })));
      if (process.argv.includes('panel')) {
        await page.evaluate(() => {const all=estimateTau2_All([-2,3],[.01,2]);renderHeterogeneityPanel({tau2_all:all,tau2Result:all.HS});});
        await page.waitForTimeout(250);
      }
      output.push({file,result,errors:[...errors]}); errors.length=0;
    }
    fs.writeFileSync(path.join(__dirname,process.argv[2] || 'before.json'),JSON.stringify(output,null,2));
    console.log(JSON.stringify(output.map(x => ({file:x.file,methods:Object.fromEntries(['HS','SJ','EB'].map(m => [m,x.result[m]]))})),null,2));
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
})().catch(e => { console.error(e);process.exitCode=1; });
