'use strict';
// P68 harness (PREREG 4.3). Reads only; computes nothing.
// node harness/run_page.cjs [--mutant Mi] [--inputs dir] [--out file]
// env: PLAYWRIGHT_CORE (path to playwright-core), CHROME (chrome.exe; default Program Files Chrome)
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : d; };
const mutant = opt('--mutant', null);
const indir = path.resolve(opt('--inputs', path.join(root, 'inputs')));
const outFile = path.resolve(opt('--out', path.join(root, 'results', mutant ? `page_${mutant}.json` : 'page.json')));
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const appDir = path.join(root, 'app');
let pageBytes = fs.readFileSync(path.join(appDir, 'pet-peese', 'index.html'));
if (mutant) {
  const m = JSON.parse(fs.readFileSync(path.join(root, 'expected', 'planted_defects.json'), 'utf8')).find(x => x.id === mutant);
  if (!m) throw new Error('unknown mutant ' + mutant);
  const s = pageBytes.toString('utf8'); const n = s.split(m.from).length - 1;
  if (n !== 1) { console.error(`[FAIL] mutant ${mutant}: pattern matches ${n} times (must be 1)`); process.exit(2); }
  pageBytes = Buffer.from(s.replace(m.from, m.to), 'utf8');
}
const pageSha = crypto.createHash('sha256').update(pageBytes).digest('hex');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  if (p === '/pet-peese/index.html') { res.writeHead(200, { 'content-type': types['.html'] }); return res.end(pageBytes); }
  const f = path.join(appDir, path.normalize(p));
  if (!f.startsWith(appDir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
const cfgs = fs.readFileSync(path.join(indir, 'configs.csv'), 'utf8').trim().split(/\r?\n/).slice(1)
  .map(l => l.split(',').map(x => x.replace(/^"|"$/g, ''))).map(c => ({ id: c[0], kind: c[1], alpha: c[2], tf: c[3] }));
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/pet-peese/`;
  const b = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const p = await b.newPage(); const cons = [];
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') cons.push(m.type() + ': ' + m.text()); });
  p.on('pageerror', e => cons.push('pageerror: ' + e.message));
  await p.goto(url, { waitUntil: 'load' });
  const ua = await p.evaluate(() => navigator.userAgent);
  const qt = await p.evaluate(() => { const o = {}; for (const df of [1, 3, 8, 28]) o[df] = qt975(df); return o; });
  const out = { meta: { url, ua, mutant, page_sha256: pageSha, when: new Date().toISOString(), playwright: require(path.join(process.env.PLAYWRIGHT_CORE || 'playwright-core', 'package.json')).version }, qt975: qt, configs: {} };
  for (const c of cfgs) {
    const text = fs.readFileSync(path.join(indir, c.id + '.txt'), 'utf8').replace(/\r?\n$/, '');
    const r = await p.evaluate(([text, alpha, tf]) => {
      const num = x => (typeof x === 'number' && !Number.isFinite(x)) ? String(x) : x;
      const clean = o => o == null ? null : JSON.parse(JSON.stringify(o, (k, v) => num(v)));
      document.getElementById('src').value = text;
      document.getElementById('alpha').value = alpha;
      document.getElementById('tf-est').value = tf;
      document.getElementById('btn-run').click();
      const rows = [...document.querySelectorAll('#res-body tr')].map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent.trim()));
      const notes = [...document.querySelectorAll('#warn-slot .note')].map(n => n.textContent.trim());
      const lines = [...document.querySelectorAll('#funnel line')].map(l => ({ stroke: l.getAttribute('stroke'), x1: l.getAttribute('x1'), y1: l.getAttribute('y1'), x2: l.getAttribute('x2'), y2: l.getAttribute('y2') }));
      const imp = [...document.querySelectorAll('#funnel circle')].filter(c => c.getAttribute('stroke') === 'var(--imputed)');
      const imputed = imp.length, imputed_xy = imp.map(c => [c.getAttribute('cx'), c.getAttribute('cy')]);
      return { rows, notes, lines, imputed, imputed_xy,
        fe: clean(window._almLastFE()), pet: clean(window._almLastPET()), peese: clean(window._almLastPEESE()),
        exp: clean(window.__almResults ? window.__almResults() : null) };
    }, [text, c.alpha, c.tf]);
    out.configs[c.id] = r;
  }
  out.console = cons;
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(out));
  console.log(`[ok] page run${mutant ? ' ' + mutant : ''}: ${Object.keys(out.configs).length} configurations, page sha256 ${pageSha.slice(0, 12)}..., console errors ${cons.length}`);
  await b.close(); server.close();
})().catch(e => { console.error(e); process.exit(1); });
