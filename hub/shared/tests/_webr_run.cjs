/* Run an R script in the repo's bundled webR (r-shiny/shinylive/webr) and print its output.
 * usage: node _webr_run.cjs script.R   (exit 0; stdout = R console output; stderr = R errors)
 * Loads metafor and its dependencies from the bundled packages. Used by the R-script export specs when no native
 * Rscript is installed (helper _cumsub_rscript.mjs findRscript() returns null). Not a spec file. */
const fs = require('fs'), path = require('path');
const base = path.resolve(__dirname, '../../../r-shiny/shinylive/webr');
const { WebR } = require(path.join(base, 'webr.cjs'));
(async () => {
  const r = new WebR({ baseUrl: base + '/', interactive: false });
  await r.init();
  const libs = ['digest', 'lattice', 'Matrix', 'nlme', 'metadat', 'numDeriv', 'mathjaxr', 'pbapply', 'metafor'];
  const pick = n => {
    const d = path.join(base, 'packages', n);
    if (fs.existsSync(d)) return path.join(d, fs.readdirSync(d).find(x => x.endsWith('.tgz')));
    const c = path.join(base, 'repo/bin/emscripten/contrib/4.5');
    return path.join(c, fs.readdirSync(c).find(x => x.startsWith(n + '_')));
  };
  for (const n of libs) {
    await r.FS.writeFile('/tmp/' + n + '.tgz', fs.readFileSync(pick(n)));
    await r.evalRVoid(`untar('/tmp/${n}.tgz',exdir=.libPaths()[1],tar="internal")`);
  }
  await r.evalRVoid('dir.create(R.home("lib"),recursive=TRUE,showWarnings=FALSE)');
  const ld = await r.evalRString('R.home("lib")');
  for (const l of ['libRblas.so', 'libRlapack.so']) await r.FS.writeFile(ld + '/' + l, fs.readFileSync(path.join(base, l)));
  const sh = await new r.Shelter();
  for (const chunk of fs.readFileSync(process.argv[2], 'utf8').split(/^#--CHUNK--$/m)) {
    const cap = await sh.captureR(chunk);
    process.stdout.write(cap.output.map(x => typeof x.data === 'string' ? x.data : (x.data && x.data.message) || JSON.stringify(x.data)).join('\n') + '\n');
  }
  await r.close();
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
