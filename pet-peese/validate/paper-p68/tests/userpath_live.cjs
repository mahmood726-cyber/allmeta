'use strict';
// P68 user path on the LIVE page (descriptive, PREREG 9). node tests/userpath_live.cjs <outdir>
// 1. served page bytes sha256 vs the archived snapshot; 2. four inputs run on the live page, displayed rows and note
// compared with the scored local run (results/page.json); 3. "Verify in R" on the built-in example: the validator tab's
// generated metafor script is saved to <outdir>/verify_in_r_script.R (run it with Rscript --vanilla).
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const root = path.resolve(__dirname, '..'); const out = path.resolve(process.argv[2] || path.join(root, 'results', 'userpath'));
const URL = 'https://mahmood726-cyber.github.io/allmeta/pet-peese/';
const ids = ['W_demo', 'W_tiny', 'G_k10_wid_below_neg_a005', 'G_k30_wid_strong_pos_a010'];
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const local = JSON.parse(fs.readFileSync(path.join(root, 'results', 'page.json'), 'utf8'));
  const cfg = Object.fromEntries(fs.readFileSync(path.join(root, 'inputs', 'configs.csv'), 'utf8').trim().split(/\r?\n/).slice(1)
    .map(l => l.split(',').map(x => x.replace(/^"|"$/g, ''))).map(c => [c[0], { alpha: c[2], tf: c[3] }]));
  const b = await chromium.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await b.newContext(); const p = await ctx.newPage(); const cons = [];
  p.on('console', m => { if (m.type() === 'error') cons.push(m.text()); });
  const resp = await p.goto(URL, { waitUntil: 'load' });
  const servedSha = crypto.createHash('sha256').update(await resp.body()).digest('hex');
  const snapSha = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, 'app', 'pet-peese', 'index.html'))).digest('hex');
  const build = await p.evaluate(() => { const el = document.querySelector('[data-build], #alm-build, .build-info'); return el ? el.textContent.trim() : null; });
  const res = { url: URL, when: new Date().toISOString(), ua: await p.evaluate(() => navigator.userAgent), served_sha256: servedSha, snapshot_sha256: snapSha,
    bytes_equal: servedSha === snapSha, build, runs: {} };
  for (const id of ids) {
    const text = fs.readFileSync(path.join(root, 'inputs', id + '.txt'), 'utf8').replace(/\r?\n$/, '');
    const r = await p.evaluate(([t, a, tf]) => { document.getElementById('src').value = t; document.getElementById('alpha').value = a;
      document.getElementById('tf-est').value = tf; document.getElementById('btn-run').click();
      return { rows: [...document.querySelectorAll('#res-body tr')].map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent.trim())),
        notes: [...document.querySelectorAll('#warn-slot .note')].map(n => n.textContent.trim()) }; }, [text, cfg[id].alpha, cfg[id].tf]);
    const L = local.configs[id];
    res.runs[id] = { rows: r.rows, notes: r.notes, equal_to_scored_local: JSON.stringify(r.rows) === JSON.stringify(L.rows) && JSON.stringify(r.notes) === JSON.stringify(L.notes) };
  }
  // Verify in R on the built-in example
  const demo = fs.readFileSync(path.join(root, 'inputs', 'W_demo.txt'), 'utf8').replace(/\r?\n$/, '');
  await p.evaluate(t => { document.getElementById('src').value = t; document.getElementById('alpha').value = '0.10'; document.getElementById('tf-est').value = 'L0'; document.getElementById('btn-run').click(); }, demo);
  const feRow = await p.evaluate(() => [...document.querySelectorAll('#res-body tr')][0].textContent);
  const [v] = await Promise.all([ctx.waitForEvent('page', { timeout: 30000 }), p.click('#btn-verify-in-r')]);
  await v.waitForLoadState('load'); await v.waitForTimeout(2000);
  const val = await v.evaluate(() => ({ url: location.href, method: document.getElementById('f-method').value, test: document.getElementById('f-test').value,
    script: document.getElementById('rscript-host').textContent, banner: (document.querySelector('#source-banner, .source-banner') || {}).textContent || null,
    data: document.getElementById('f-data').value }));
  fs.writeFileSync(path.join(out, 'verify_in_r_script.R'), val.script.replace(/\r?\n?$/, '\n'));
  res.verify_in_r = { url: val.url, method: val.method, test: val.test, banner: val.banner, data_lines: val.data.split('\n').length, page_fe_row: feRow };
  res.console_errors = cons;
  fs.writeFileSync(path.join(out, 'userpath_live.json'), JSON.stringify(res, null, 1));
  console.log('USERPATH', JSON.stringify({ bytes_equal: res.bytes_equal, runs_equal: Object.values(res.runs).map(x => x.equal_to_scored_local), verify: res.verify_in_r.url, method: val.method, test: val.test }));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
