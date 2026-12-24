// Page vs R: rob-traffic-light against robvis 0.3.1 and prisma-flow against PRISMA2020 1.1.5.
// usage: node compare.cjs   (pinned R values come from robvis_output.txt / prisma2020_labels.txt, produced by the two .R scripts)
const { chromium } = require(require.resolve('playwright', { paths: [require('path').join(__dirname, '../../../hub/shared/tests')] }));
const fs = require('fs'), path = require('path'); const root = path.resolve(__dirname, '../../..');
const out = []; const chk = (name, ok, detail) => { out.push({ name, ok: !!ok, detail }); };
(async () => {
  const b = await chromium.launch();
  // ---- traffic light vs robvis (four trials A-D; D1..D5, Overall)
  let pg = await b.newPage(); await pg.goto('file://' + root + '/rob-traffic-light/index.html');
  await pg.fill('#f-domains', 'D1, D2, D3, D4, D5, Overall');
  await pg.fill('#f-data', 'A, low, low, low, low, low, some\nB, low, some, low, low, low, some\nC, high, some, low, low, some, high\nD, low, low, some, low, low, some');
  await pg.waitForTimeout(400);
  const cells = await pg.evaluate(() => [...document.querySelectorAll('#svg-host svg circle[r="12"]')].map(c => [c.getAttribute('fill'), c.nextElementSibling.textContent]));
  const rob = fs.readFileSync(path.join(__dirname, 'robvis_output.txt'), 'utf8');
  // robvis judgement per cell, row-wise A..D x D1..Overall
  const R = {}; for (const m of rob.matchAll(/^\s*\d+\s+([A-D])\s+(D\d|Overall)\s+([lsh])\s*$/gm)) (R[m[1]] ??= []).push([m[2], m[3]]);
  const order = ['D1', 'D2', 'D3', 'D4', 'D5', 'Overall'];
  const rVals = ['A', 'B', 'C', 'D'].flatMap(st => order.map(d => R[st].find(x => x[0] === d)[1]));
  const sym = { l: '+', s: '-', h: 'x' }; const colOrder = { l: 0, s: 1, h: 2 };
  const norm = g => g === '\u2212' ? '-' : g === '\u00d7' ? 'x' : g;
  chk('24 cells drawn', cells.length === 24 && rVals.length === 24, cells.length + ' / ' + rVals.length);
  chk('glyph of every cell equals the robvis symbol (l +, s -, h x)', cells.every((c, i) => norm(c[1]) === sym[rVals[i]]), '');
  const colourOf = {}; cells.forEach((c, i) => { (colourOf[rVals[i]] ??= new Set()).add(c[0]); });
  chk('one colour per judgement, three distinct', ['l', 's', 'h'].every(k => colourOf[k] && colourOf[k].size === 1) && new Set(['l', 's', 'h'].map(k => [...colourOf[k]][0])).size === 3, JSON.stringify(Object.fromEntries(Object.entries(colourOf).map(([k, v]) => [k, [...v]]))));
  chk('colours equal robvis cochrane colours (expected NOT to hold: page uses its own palette)', ['l', 's', 'h'].every(k => [...colourOf[k]][0].toLowerCase() === ({ l: '#02c100', s: '#e2df07', h: '#bf0000' })[k]), 'page ' + ['l', 's', 'h'].map(k => [...colourOf[k]][0]).join('/'));
  // summary bar: robvis weighted fill fractions (ymin..ymax) per domain, from output; page prints percentages
  const pct = await pg.evaluate(() => [...document.querySelectorAll('#svg-host svg text')].map(t => t.textContent).filter(t => /^\d+%$/.test(t)));
  const nums = pct.slice(0, 11).map(p => +p.replace('%', '') / 100);
  const rExp = [.75, .25, .5, .5, .75, .25, 1, .75, .25, .75, .25];
  chk('page bar fractions (in page order) equal the robvis ymax-ymin values', JSON.stringify(nums) === JSON.stringify(rExp), JSON.stringify(nums));
  // ---- flow vs PRISMA2020
  pg = await b.newPage(); await pg.goto('file://' + root + '/prisma-flow/index.html');
  await pg.evaluate(() => localStorage.setItem('prisma-flow-v1', JSON.stringify({ db: 2019, reg: 0, removed: 17, screened: 2002, excludedScreen: 1619, sought: 383, notRetrieved: 0, assessed: 383, excludedEligible: 283, studies: 100, reports: 100, title: '' })));
  await pg.reload(); await pg.waitForTimeout(400);
  const txt = (await pg.evaluate(() => [...document.querySelectorAll('#svg-host svg text')].map(t => t.textContent.replace(/\s+/g, ' ').trim()))).join(' | ');
  const labels = fs.readFileSync(path.join(__dirname, 'prisma2020_labels.txt'), 'utf8');
  const nR = [...labels.matchAll(/n = ([\d,]+)/g)].map(m => m[1]);
  chk('every count PRISMA2020 prints appears in the page diagram with the same digits and separators', nR.filter(n => n !== '0').every(n => txt.includes('(n = ' + n + ')')), nR.join(' '));
  for (const lab of ['Records screened', 'Records excluded', 'Reports sought for retrieval', 'Reports not retrieved', 'Reports assessed for eligibility', 'Reports excluded']) chk('box label "' + lab + '" in both', labels.includes(lab) && txt.includes(lab), '');
  await b.close();
  for (const r of out) console.log((r.ok ? 'PASS' : 'DIFF') + '  ' + r.name + (r.detail ? '  [' + r.detail + ']' : ''));
})();
