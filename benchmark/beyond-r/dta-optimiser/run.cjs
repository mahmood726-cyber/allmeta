// Runs the corpus through (1) the page's JS engine and (2) mada::reitsma in real WebR, with the base-R oracle.
// usage: node run.cjs [port] [chunk] ; needs `python3 -m http.server <port>` from the repo root.
const {chromium}=require('playwright'),fs=require('fs'),path=require('path');
const port=process.argv[2]||8112, CH=+process.argv[3]||40, dir=__dirname;
(async()=>{const corpus=JSON.parse(fs.readFileSync(path.join(dir,'corpus.json'))),b=await chromium.launch(),p=await b.newPage();
p.setDefaultTimeout(0);await p.goto(`http://localhost:${port}/dta-sroc/index.html`);
const pageFits=await p.evaluate(cs=>cs.map(c=>{try{const f=window.AlmDTABivariate?window.AlmDTABivariate.fit(c.rows.map(r=>({tp:r[0],fp:r[1],fn:r[2],tn:r[3]})),{method:'reml'}):null;
  return f?{ok:true,Psi:f.Psi,logLik:f.logLik,converged:f.converged,niter:f.niter,coef:f.coef}:{ok:false,err:'engine global missing'}}catch(e){return{ok:false,err:String(e.message||e)}}}),corpus);
const oracleR=fs.readFileSync(path.join(dir,'oracle.R'),'utf8'),out=[];
for(let s=0;s<corpus.length;s+=CH){
  const sl=corpus.slice(s,s+CH);
  const js=sl.map((c,j)=>{const pf=pageFits[s+j];const col=i=>c.rows.map(r=>r[i]).join(',');
    return `list(id=${JSON.stringify(c.id)}, d=data.frame(TP=c(${col(0)}),FP=c(${col(1)}),FN=c(${col(2)}),TN=c(${col(3)})), page=${pf.ok?`matrix(c(${pf.Psi[0][0]},${pf.Psi[0][1]},${pf.Psi[1][0]},${pf.Psi[1][1]}),2)`:'NULL'})`}).join(',\n');
  const script=`suppressPackageStartupMessages(library(mada))\n${oracleR}\ncorp <- list(${js})\n`+
`for (z in corp) { d <- z$d; P <- prep(d); warns <- character(0)
  f <- tryCatch(withCallingHandlers(reitsma(d), warning=function(w){warns <<- c(warns, conditionMessage(w)); invokeRestart("muffleWarning")}), error=function(e) e)
  if (inherits(f, "error")) { cat(sprintf("R|%s|ERROR|%s\\n", z$id, gsub("[|\\n]", " ", conditionMessage(f)))); next }
  llR <- reml_ll(f$Psi, P); llP <- if (is.null(z$page)) NA else reml_ll(z$page, P); o <- oracle(P)
  cat(sprintf("R|%s|OK|%d|%s|%d|%.10f|%.10f|%.10f|%.6f|%.6f|%.6f|%.6f|%.6f|%.6f|%s\\n", z$id, nrow(d), as.character(f$converged), as.integer(f$niter), llR, llP, o$ll,
    f$Psi[1,1], f$Psi[2,2], f$Psi[1,2], o$Psi[1,1], o$Psi[2,2], o$Psi[1,2], gsub("[|\\n]", " ", paste(warns, collapse=" ; ")))) }`;
  const r=await p.evaluate(async s=>await window.AlmWebR.runR({script:s,packages:['mada']}),script);
  if(!r.ok){console.error('chunk',s,'failed',r.error);out.push(`R|CHUNK${s}|FAIL|${String(r.error).replace(/\n/g,' ')}`);}
  else r.stdout.split('\n').filter(l=>l.startsWith('R|')).forEach(l=>out.push(l));
  console.error('done',Math.min(s+CH,corpus.length),'/',corpus.length);}
fs.writeFileSync(path.join(dir,'raw-r-output.txt'),out.join('\n'));fs.writeFileSync(path.join(dir,'page-fits.json'),JSON.stringify(pageFits));await b.close()})()
