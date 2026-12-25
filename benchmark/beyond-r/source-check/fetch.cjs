/* Fetches the abstracts listed in dois.txt from Crossref (they are not stored here). node fetch.cjs abstracts.json */
'use strict';
const fs = require('fs'), path = require('path');
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', middot: '\u00b7', minus: '\u2212', ndash: '\u2013' };
const un = s => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : ENT[n] || m);
(async () => {
  const dois = fs.readFileSync(path.join(__dirname, 'dois.txt'), 'utf8').trim().split('\n'), out = {}; let i = 0;
  await Promise.all([0, 1, 2].map(async () => { while (i < dois.length) { const d = dois[i++]; for (let t = 0; t < 4; t++) { const r = await fetch('https://api.crossref.org/works/' + encodeURIComponent(d)); if (r.ok) { const m = (await r.json()).message; if (m.abstract) out[d] = [(m['container-title'] || [''])[0], un(un(m.abstract.replace(/<[^>]+>/g, ' '))).replace(/\s+/g, ' ')]; break; } await new Promise(z => setTimeout(z, 2000 * (t + 1))); } } }));
  fs.writeFileSync(process.argv[2], JSON.stringify(out)); console.log(Object.keys(out).length + ' of ' + dois.length + ' abstracts');
})();
