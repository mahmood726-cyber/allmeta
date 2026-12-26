#!/bin/sh
# Regenerate corpus + R reference from scratch, diff against the committed files, then score the current engine.
# needs Rscript (R 4.6.0, metafor, jsonlite) and node.   Run from anywhere.
set -e; cd "$(dirname "$0")"; T=$(mktemp -d); command -v cygpath >/dev/null && T=$(cygpath -m "$T")
Rscript --vanilla R/gen_corpus.R "$T/corpus.json"
Rscript --vanilla R/reference.R "$T/corpus.json" "$T/reference.json"
cmp "$T/corpus.json" expected/corpus.json
node -e "const a=JSON.parse(require('fs').readFileSync('$T/reference.json')),b=JSON.parse(require('fs').readFileSync('expected/reference.json'));let m=0;(function w(x,y,p){if(typeof x==='number'&&typeof y==='number'){if(Math.abs(x-y)>1e-12*Math.max(1,Math.abs(y)))m++}else if(x&&typeof x==='object'){for(const k of Object.keys(x))w(x[k],y[k],p+'/'+k)}else if(x!==y)m++})(a,b,'');if(m){console.error('reference differs in',m);process.exit(1)}console.log('reference reproduced (R/metafor version-tolerant, 1e-12)')"
node run_page.cjs expected/corpus.json "$T/page.json"
node score.cjs expected/reference.json "$T/page.json"
