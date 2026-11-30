const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {pathToFileURL} = require('node:url');
const {spawnSync} = require('node:child_process');
const chrome = process.env.CHROME || path.join(process.env.ProgramFiles || '', 'Google', 'Chrome', 'Application', 'chrome.exe');
test('headless Chrome: default display, paste validation, file upload, receipt and R-script user path', {skip: !fs.existsSync(chrome) && 'Chrome unavailable'}, () => {
  const dir = fs.mkdtempSync(path.join(__dirname, 'browser-temp-'));
  const app = path.resolve(__dirname, '..');
  const baseline = JSON.parse(fs.readFileSync(path.join(__dirname,'default-display.json'),'utf8'));
  const checks = async function (baseline) {
    function check(ok, message) {if (!ok) throw Error(message);}
    const $ = id => document.getElementById(id);
    for (const [id, fields] of Object.entries(baseline)) for (const [field,value] of Object.entries(fields)) {
      // The VM does not mirror innerHTML/textContent setters. Compare the populated field.
      if (value) check($(id)[field] === value, 'Default changed: '+id+'.'+field);
    }
    $('est').value='1.6junk'; $('run').click();
    check($('verdict').textContent.includes('Estimate: enter a finite number'), 'Manual error');
    check(window._almLastRevBayes === null && $('tbl').hidden, 'Stale result');
    $('csv-input').value='scale,est,lo,hi,alpha\nratio,1.6,1.15,2.23,0.05';
    $('import-csv').click();
    check(window._almLastRevBayes.est === 1.6, 'CSV paste');
    $('csv-input').value='scale;est;lo;hi;alpha\nratio;1,6;1,15;2,23;0,05';
    $('import-csv').click();
    check($('io-status').textContent.includes('Line 2, est: decimal comma'), 'Decimal refusal');
    const transfer = new DataTransfer();
    transfer.items.add(new File(['scale,est,lo,hi,alpha\ndiff,0.35,0.12,0.58,0.05'], 'example.csv', {type:'text/csv'}));
    $('csv-file').files=transfer.files;
    $('csv-file').dispatchEvent(new Event('change'));
    await new Promise(resolve => setTimeout(resolve,100));
    check(window._almLastRevBayes?.scale === 'diff', 'File upload');
    const data = await RevBayesIO.receipt(window._almLastRevBayes);
    check(data.checksum.value.length === 64, 'SHA-256');
    check(RevBayesIO.toCSV(data).includes('analysis.r.intrinsic.scepticalP'), 'CSV result');
    check(RevBayesRCheck.buildScript(window._almLastRevBayes).includes('est <- 0.35'), 'R current inputs');
    check($('verdict').getAttribute('role') === 'status', 'Live status');
  };
  let html = fs.readFileSync(path.join(app,'index.html'),'utf8');
  html = html.replace('<head>', '<head><base href="'+pathToFileURL(app+path.sep).href+'">');
  html = html.replace('</body>', '<script>('+checks.toString()+')('+JSON.stringify(baseline)+').then(()=>document.body.setAttribute("data-e2e","PASS")).catch(e=>document.body.setAttribute("data-e2e","FAIL: "+e.message));</script></body>');
  const fixture = path.join(dir,'page.html');
  fs.writeFileSync(fixture,html);
  try {
    const run = spawnSync(chrome, ['--headless=new','--disable-gpu','--in-process-gpu','--disable-software-rasterizer','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-component-update','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND','--user-data-dir='+path.join(dir,'profile'),'--dump-dom','--virtual-time-budget=5000',pathToFileURL(fixture).href], {encoding:'utf8',timeout:60000,maxBuffer:4*1024*1024,windowsHide:true});
    assert.ifError(run.error);
    assert.equal(run.status,0,run.stderr);
    assert.match(run.stdout, /data-e2e="PASS"/, (run.stdout.match(/data-e2e="[^"]*"/)||[])[0] || run.stderr);
  } finally { if (path.dirname(path.resolve(dir)) !== path.resolve(__dirname)) throw Error('Refusing cleanup outside test directory'); fs.rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:200}); }
});
