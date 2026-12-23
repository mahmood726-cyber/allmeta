// Runs an R script in the repo's own WebR bundle (metasens, metafor, meta) through the page runner shared/webr-runner.js.
// usage: NODE_PATH=<dir with playwright> node webr-run.cjs <script.R> [port] > out.txt
const {chromium}=require('playwright'),fs=require('fs');
(async()=>{const port=process.argv[3]||'8113',script=fs.readFileSync(process.argv[2],'utf8');
 const b=await chromium.launch(),p=await b.newPage();
 await p.goto('http://localhost:'+port+'/analyse-my-data/index.html');
 const r=await p.evaluate(async s=>await window.AlmWebR.runR({script:s,packages:['metasens','meta','metafor']}),script);
 if(!r.ok){console.error('WEBR ERROR',r.error);process.exitCode=1}else{console.log(r.stdout);console.error(JSON.stringify(r.versions))}
 await b.close()})();
