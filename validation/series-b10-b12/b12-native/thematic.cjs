// Types made-up projects into the thematic synthesis page and saves what was typed and what the page shows and exports.
// usage: node thematic.cjs <output folder>     then: Rscript thematic.R <output folder>
const fs = require('fs'), path = require('path'), root = path.resolve(__dirname, '../../..');
let pw; for (const p of [undefined, path.join(root, 'hub/shared/tests')]) { try { pw = require(p ? require.resolve('playwright', { paths: [p] }) : 'playwright'); break; } catch (e) {} }
let s = 20261230; const rnd = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, int = n => Math.floor(rnd() * n), pick = a => a[int(a.length)];
// awkward labels on purpose: same words in another case, same code under two themes, names JavaScript uses itself, markup, accents, numbers
const CODES = ['fear of stigma', 'Fear of stigma', 'transport cost', 'cost', '10', '2', 'constructor', '__proto__', 'toString', '<b>trust</b>', 'trust & respect', 'peur du "regard"', 'Zeit für Fragen', 'family, friends', "nurse's time", 'opening hours', 'خوف', 'waiting'];
const THEMES = ['Social barriers', 'social barriers', 'Cost', '1', 'constructor', '__proto__', 'Care & respect', '<i>Access</i>', 'Barrières', 'hasOwnProperty'];
const WORDS = 'I was afraid to go alone because the clinic closed before work and nobody explained why “it” mattered, she said; 50% <never> came & left'.split(' ');
const project = () => { const c = Array.from({ length: 1 + int(12) }, () => pick(CODES)), t = Array.from({ length: 1 + int(5) }, () => pick(THEMES));
  return Array.from({ length: 1 + int(40) }, () => ({ study: rnd() < 0.1 ? '' : 'Study ' + (1 + int(8)), quote: Array.from({ length: 3 + int(15) }, () => pick(WORDS)).join(' ') + (rnd() < 0.2 ? '\nsecond line' : ''), code: pick(c), theme: pick(t) })); };
(async () => {
  const N = +process.argv[3] || 200, all = Array.from({ length: N }, project), dels = all.map(p => int(p.length)), out = [];
  const b = await pw.chromium.launch();
  await Promise.all([0, 1, 2, 3].map(async w => { const pg = await (await b.newContext()).newPage();   // four separate browser profiles at once
  await pg.goto('file://' + root + '/thematic-synthesis/index.html');
  const read = async () => {
    const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('#btn-export')]);
    return { exported: JSON.parse(fs.readFileSync(await dl.path(), 'utf8') , (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? { keys: Object.keys(v), values: Object.keys(v).map(q => v[q]) } : v),
      tree: await pg.evaluate(() => { const r = []; let th; for (const e of document.querySelectorAll('#tree text')) { const z = e.getAttribute('font-size'); if (z === '12') th = e.textContent; else if (z === '11') r.push({ theme: th, code: e.textContent }); else if (z === '10') r[r.length - 1].count = +e.textContent.slice(1); } return r; }),
      rows: await pg.evaluate(() => [...document.querySelectorAll('#tbl tr')].map(r => [...r.cells].slice(0, 3).map(c => c.textContent))) }; };
  for (let i = w; i < N; i += 4) {
    const typed = all[i]; await pg.evaluate(() => { localStorage.clear(); }); await pg.reload();
    await pg.evaluate(rows => { const g = id => document.getElementById(id); for (const r of rows) { g('q-text').value = r.quote; g('q-study').value = r.study; g('q-code').value = '  ' + r.code + ' '; g('q-theme').value = r.theme; g('btn-add').click(); } }, typed);
    const first = await read(); await pg.reload(); const again = await read();          // the saved work must come back unchanged
    const del = dels[i]; await pg.locator('#tbl [data-del]').nth(del).click();
    const rest = typed.filter((_, k) => k !== del); out[i] = { typed, first, reloadSame: JSON.stringify(first) === JSON.stringify(again), rest, after: rest.length ? await read() : null };
  }
  }));
  await b.close(); fs.mkdirSync(process.argv[2], { recursive: true }); fs.writeFileSync(path.join(process.argv[2], 'thematic_page.json'), JSON.stringify(out));
  console.log(N + ' projects, ' + out.reduce((a, o) => a + o.typed.length, 0) + ' quotations');
})().catch(e => { console.error(e); process.exit(2); });
