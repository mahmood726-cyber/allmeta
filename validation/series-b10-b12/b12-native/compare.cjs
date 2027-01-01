// The two B12 figures against native robvis and PRISMA2020, layout included.
// usage: node compare.cjs <folder written by figures.R>    exit code 1 if anything differs
const fs = require('fs'), path = require('path'), root = path.resolve(__dirname, '../../..');
let pw; for (const p of [undefined, path.join(root, 'hub/shared/tests')]) { try { pw = require(p ? require.resolve('playwright', { paths: [p] }) : 'playwright'); break; } catch (e) {} }
const dir = path.resolve(process.argv[2]), res = []; const chk = (name, ok, detail = '') => res.push({ name, ok: !!ok, detail: ok ? '' : String(detail).slice(0, 600) });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const R = JSON.parse(fs.readFileSync(path.join(dir, 'robvis.json'), 'utf8'));
const nums = s => [...s.matchAll(/\(n = ([\d,]+)\)/g)].map(m => m[1]);
const NAME = [[/^records identified from/i, 'identified'], [/^records removed before screening/i, 'removed'], [/^records screened/i, 'screened'], [/^records excluded/i, 'records excluded'],
  [/^reports sought for retrieval/i, 'sought'], [/^reports not retrieved/i, 'not retrieved'], [/^reports assessed for eligibility/i, 'assessed'], [/^reports excluded/i, 'reports excluded'],
  [/^(new )?studies included in review/i, 'included']];
const nameOf = t => (NAME.find(([r]) => r.test(t.trim())) || [])[1];
// second column: a box to the right of the whole first column (its side boxes included)
function columns(boxes) {
  const m = {}; const xs = boxes.filter(b => b.n === 'removed').map(b => b.x + b.w);
  for (const b of boxes) { const k = (b.x > xs[0] ? 'other: ' : '') + b.n; if (m[k]) { const o = m[k], x2 = Math.max(o.x + o.w, b.x + b.w), y2 = Math.max(o.y + o.h, b.y + b.h); o.x = Math.min(o.x, b.x); o.y = Math.min(o.y, b.y); o.w = x2 - o.x; o.h = y2 - o.y; o.text += ' ' + b.text; } else m[k] = { ...b }; }
  return m;   // the page draws databases and registers as two boxes; they are joined into one here
}
const rel = (a, b, tol) => Math.abs(a - b) <= tol ? '=' : a < b ? '<' : '>';
(async () => {
  const b = await pw.chromium.launch();
  // ---- traffic-light plot and summary bar
  const word = { Low: 'low', 'Some concerns': 'some concerns', High: 'high', Moderate: 'moderate', Serious: 'serious', Critical: 'critical' };
  const glyph = g => ({ '\u2212': '-', '\u00d7': 'x' })[g] || g;
  for (const [tool, ptool] of [['ROB2', 'rob2'], ['ROBINS-I', 'robins-i']]) for (const col of ['cochrane', 'colourblind']) {
    const pg = await b.newPage(); await pg.goto('file://' + root + '/rob-traffic-light/index.html');
    const inp = R.inputs[tool], doms = Object.keys(inp[0]).filter(k => !['Study', 'Weight'].includes(k));
    await pg.selectOption('#f-tool', ptool); if (col === 'colourblind') await pg.selectOption('#f-palette', 'colourblind');
    await pg.fill('#f-domains', doms.join(', ')); await pg.fill('#f-data', inp.map(r => [r.Study, ...doms.map(d => word[r[d]])].join(', ')).join('\n')); await pg.waitForTimeout(400);
    const got = await pg.evaluate(() => [...document.querySelectorAll('#svg-host svg circle[r="12"]')].map(c => ({ x: +c.getAttribute('cx'), y: +c.getAttribute('cy'), fill: c.getAttribute('fill').toLowerCase(), g: c.nextElementSibling.textContent })));
    const ys = [...new Set(got.map(c => c.y))].sort((a, b) => a - b), xs = [...new Set(got.map(c => c.x))].sort((a, b) => a - b), id = tool + '_' + col;
    // place on the page: row = study in the order given, column = domain in the order given
    const page = got.map(c => [inp[ys.indexOf(c.y)] && inp[ys.indexOf(c.y)].Study, doms[xs.indexOf(c.x)], c.fill, glyph(c.g)].join('|')).sort();
    const r = R.cells[id].map(c => [c.study, c.domain, c.fill, c.symbol].join('|')).sort();
    chk(`robvis ${id}: ${r.length} cells, same place, colour and symbol`, r.length === inp.length * doms.length && same(page, r), 'page ' + page.filter(x => !r.includes(x)) + ' / R ' + r.filter(x => !page.includes(x)));
    await pg.locator('#svg-host svg').screenshot({ path: path.join(dir, `page_${id}.png`) });
    if (col === 'cochrane') for (const w of tool === 'ROB2' ? ['ROB2', 'ROB2_weighted'] : ['ROBINS-I']) {
      const bars = await pg.evaluate(() => { const els = [...document.querySelector('#svg-host svg').children], out = []; let on = false, segs = [];
        for (const e of els) { if (e.textContent.includes('SUMMARY')) { on = true; continue; } if (!on) continue;
          if (e.tagName === 'rect' && e.getAttribute('fill') !== 'none') segs.push([e.getAttribute('fill').toLowerCase(), +e.getAttribute('width')]);
          else if (e.tagName === 'rect') { out.push(segs.map(([f, x]) => f + ' ' + (x / +e.getAttribute('width')).toFixed(4))); segs = []; } } return out; });
      const by = {}; for (const s of R.bars[w]) if (s.share > 1e-9) (by[s.domain] ??= []).push(s.fill + ' ' + s.share.toFixed(4));
      const canon = a => a.map(x => [...x].sort().join(',')).sort();
      chk(`robvis ${w}: every segment of the summary bar`, same(canon(bars), canon(Object.values(by))), JSON.stringify([bars, by]));
    }
    await pg.close();
  }
  // ---- flow diagram
  const main = { db: 2019, reg: 0, removed: 14, removedDup: 14, removedAuto: 0, removedOther: 0, screened: 2005, excludedScreen: 1622, sought: 383, notRetrieved: 0, assessed: 383, excludedEligible: 283, studies: 100, reports: 100, updated: true, title: '' };
  const two = { ...main, reg: 40, removed: 54, removedDup: 44, removedAuto: 6, removedOther: 4, websites: 10, organisations: 5, citations: 20, otherSought: 35, otherNotRetrieved: 3, otherAssessed: 32, otherExcluded: 20, studies: 112, reports: 115 };
  for (const [name, state] of [['one_column', main], ['two_columns', two]]) {
    const pg = await b.newPage();
    // R's own drawing, read back from its SVG
    await pg.setContent('<body>' + fs.readFileSync(path.join(dir, `prisma2020_${name}.svg`), 'utf8').replace(/^[\s\S]*?(?=<svg)/, '') + '</body>');
    const r = await pg.evaluate(() => {
      const white = s => /^(white|#ffffff|transparent|none)$/i.test(s || ''), t = e => e.querySelector('title').textContent;
      return { nodes: [...document.querySelectorAll('g.node')].map(g => { const p = g.querySelector('polygon,path'), q = p ? p.getBBox() : { x: 0, y: 0, width: 0, height: 0 }; return { id: t(g), x: q.x, y: q.y, w: q.width, h: q.height, text: [...g.querySelectorAll('text')].map(x => x.textContent).join(' ').replace(/\s+/g, ' ') }; }),
        edges: [...document.querySelectorAll('g.edge')].map(g => ({ id: t(g), white: white(g.querySelector('path').getAttribute('stroke')) })) }; });
    const rb = columns(r.nodes.map(n => ({ ...n, n: nameOf(n.text) })).filter(n => n.n)), idOf = {};
    for (const [k, v] of Object.entries(rb)) idOf[v.id] = k;
    idOf.C = 'reports excluded';                 // C is PRISMA2020's invisible anchor at the position of that box
    let re = r.edges.filter(e => !e.white).map(e => e.id.split('->'));
    const into = {}; re.forEach(([a, c]) => { if (!idOf[c]) into[c] = a; });   // a bend point (B) joins two pieces of one arrow
    const rEdges = [...new Set(re.filter(([, c]) => idOf[c]).map(([a, c]) => (idOf[a] || idOf[into[a]] || a) + ' -> ' + idOf[c]))].sort();
    // the page
    await pg.goto('file://' + root + '/prisma-flow/index.html'); await pg.evaluate(s => localStorage.setItem('prisma-flow-v1', JSON.stringify(s)), state); await pg.reload(); await pg.waitForTimeout(500);
    const p = await pg.evaluate(() => { const s = document.querySelector('#svg-host svg'), n = (e, a) => +e.getAttribute(a), out = { boxes: [], arrows: [] };
      for (const e of s.querySelectorAll('rect[rx="3"]')) { let t = [], q = e.nextElementSibling; while (q && q.tagName === 'text' && q.getAttribute('font-size') === '12' && q.getAttribute('text-anchor') === 'middle') { t.push(q.textContent); q = q.nextElementSibling; } out.boxes.push({ x: n(e, 'x'), y: n(e, 'y'), w: n(e, 'width'), h: n(e, 'height'), text: t.join(' ') }); }
      for (const e of s.querySelectorAll('[marker-end]')) { if (e.tagName === 'line') out.arrows.push([n(e, 'x1'), n(e, 'y1'), n(e, 'x2'), n(e, 'y2')]); else { const q = e.getAttribute('points').trim().split(/\s+/).map(z => z.split(',').map(Number)); out.arrows.push([...q[0], ...q[q.length - 1]]); } } return out; });
    const pb = columns(p.boxes.map(x => ({ ...x, n: nameOf(x.text) })));
    const near = (x, y) => Object.entries(pb).map(([k, o]) => [k, Math.hypot(Math.max(o.x - x, 0, x - o.x - o.w), Math.max(o.y - y, 0, y - o.y - o.h))]).sort((a, c) => a[1] - c[1])[0];
    const pEdges = p.arrows.map(([a, c, d, e]) => { const s = near(a, c), t = near(d, e); return s[1] <= 23 && t[1] <= 3 ? s[0] + ' -> ' + t[0] : 'loose arrow ' + [a, c, d, e]; }).sort();
    const K = Object.keys(rb).sort(), pK = Object.keys(pb).sort();
    chk(`PRISMA2020 ${name}: the same ${K.length} boxes`, p.boxes.every(x => nameOf(x.text)) && K.length >= 9 && same(K, pK), K + ' / ' + pK);
    chk(`PRISMA2020 ${name}: the same ${rEdges.length} arrows between the same boxes`, rEdges.length >= 8 && same(rEdges, pEdges), 'R ' + rEdges + ' / page ' + pEdges);
    const bad = []; let pairs = 0; const cx = o => o.x + o.w / 2, cy = o => o.y + o.h / 2;
    for (let i = 0; i < K.length; i++) for (let j = i + 1; j < K.length; j++) { const A = rb[K[i]], B = rb[K[j]], a = pb[K[i]], c = pb[K[j]]; if (!a || !c) continue; pairs++;
      // R centres boxes of a row on one line; the page lines up their tops
      const w = [rel(cx(A), cx(B), 3), rel(cy(A), cy(B), 3)], g = [rel(cx(a), cx(c), 3), rel(a.y, c.y, 1)]; if (!same(w, g)) bad.push(`${K[i]} / ${K[j]}: R ${w}, page ${g}`); }
    chk(`PRISMA2020 ${name}: left/right and above/below the same for all ${pairs} pairs of boxes`, pairs === K.length * (K.length - 1) / 2 && !bad.length, bad.join('; '));
    for (const k of K) { const w = nums(rb[k].text), g = nums((pb[k] || { text: '' }).text.replace(/Total \(n = [\d,]+\)/, '').replace(/ {2,}/g, ' ')); chk(`PRISMA2020 ${name}: counts in "${k}" (${w})`, w.length && same(w, g), w + ' / ' + g); }
    // no box overlaps another, no box leaves the drawing
    const o = Object.entries(pb), over = []; for (let i = 0; i < o.length; i++) for (let j = i + 1; j < o.length; j++) { const [m, a] = o[i], [n, c] = o[j]; if (a.x < c.x + c.w && c.x < a.x + a.w && a.y < c.y + c.h && c.y < a.y + a.h) over.push(m + '/' + n); } chk(`page ${name}: no boxes overlap`, !over.length, over);
    await pg.locator('#svg-host svg').screenshot({ path: path.join(dir, `page_flow_${name}.png`) }); await pg.close();
  }
  await b.close();
  fs.writeFileSync(path.join(dir, 'figures_result.json'), JSON.stringify({ versions: R.versions, checks: res.length, failed: res.filter(r => !r.ok).length, res }, null, 1) + '\n');
  for (const r of res) console.log((r.ok ? 'PASS  ' : 'DIFF  ') + r.name + (r.detail ? '  [' + r.detail + ']' : ''));
  console.log(`${res.filter(r => r.ok).length} of ${res.length} agree`); process.exit(res.every(r => r.ok) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
