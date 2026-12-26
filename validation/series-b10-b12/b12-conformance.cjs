// B12 conformance check (PROTOCOL.md section 4). usage: node b12-conformance.cjs <repo-root> <out.json>
// Reference tables below are frozen from the published instruments (see protocol); edit them to correct a reference.
const { chromium } = require(require.resolve('playwright', { paths: [require('path').join(__dirname, '../../hub/shared/tests')] })); const fs = require('fs');
const root = process.argv[2], out = process.argv[3];
const REF = {
  rob2Ids: ['1.1','1.2','1.3','2.1','2.2','2.3','2.4','2.5','2.6','2.7','3.1','3.2','3.3','3.4','4.1','4.2','4.3','4.4','4.5','5.1','5.2','5.3'],
  rob2Resp: ['Y','PY','PN','N','NI'],
  quadasIds: ['1.1','1.2','1.3','2.1','2.2','3.1','3.2','4.1','4.2','4.3','4.4'],
  quadasDomains: ['D1', 'D2', 'D3', 'D4'],
  quadasApplicability: ['D1', 'D2', 'D3'],
  robinsIDomains: ['confound', 'selection', 'classification', 'deviation', 'missing', 'measurement', 'report'],
  robinsILevels: ['Low', 'Moderate', 'Serious', 'Critical'],
  robinsEDomains: ['confound', 'exposure', 'selection', 'post-exposure', 'missing', 'outcome', 'report'],
  robinsELevels: ['Low', 'Some concerns', 'High', 'Very high'],
  cerqualComponents: ['methodological limitations', 'coherence', 'adequacy', 'relevance'],
  cerqualConcern: ['No or very minor concerns', 'Minor concerns', 'Moderate concerns', 'Serious concerns'],
  cerqualConfidence: ['High', 'Moderate', 'Low', 'Very low'],
  prisma2020Ids: ['1','2','3','4','5','6','7','8','9','10a','10b','11','12','13a','13b','13c','13d','13e','13f','14','15','16a','16b','17','18','19','20a','20b','20c','20d','21','22','23a','23b','23c','23d','24a','24b','24c','25','26','27'],
  prismaNmaItems: 32,
  robvis: { low: '+', some: '-', high: 'x' },
  // Frozen local palette contract: rob-traffic-light/tests/test_rob_traffic_light.py.
  robvisColours: { low: '#02c100', some: '#e2df07', high: '#bf0000' },
  flowBoxes: ['Identification', 'Records removed before screening', 'Records screened', 'Records excluded', 'Reports sought for retrieval', 'Reports not retrieved', 'Reports assessed for eligibility', 'Reports excluded', 'Studies included in review', 'Reports of included studies'],
  thomasHarden: ['coding', 'descriptive themes', 'analytical themes'],
};
const R = [];
const add = (instrument, check, expected, found, pass) => R.push({ instrument, check, expected, found, pass: !!pass });
(async () => {
  const b = await chromium.launch();
  const open = async (p) => { const pg = await b.newPage(); await pg.goto('file://' + root + '/' + p + '/index.html'); await pg.waitForTimeout(500); await pg.evaluate(() => document.querySelectorAll('details').forEach(d => d.open = true)); return pg; };
  const text = pg => pg.evaluate(() => document.body.innerText);
  const ids = t => [...t.matchAll(/^(\d\.\d)\s+—/gm)].map(m => m[1]);
  // ---- RoB 2
  let pg = await open('rob2'); let t = await text(pg); const rid = ids(t);
  add('RoB 2', 'signalling questions (published: 22)', REF.rob2Ids.length, rid.length, rid.length === 22);
  add('RoB 2', 'question ids equal the published ids', REF.rob2Ids.join(' '), rid.join(' '), rid.join(' ') === REF.rob2Ids.join(' '));
  // Item completeness is checked above; each rendered question must separately
  // offer usable choices. The page intentionally uses transparent, labeled radios.
  const rv = await pg.evaluate(() => [...document.querySelectorAll('fieldset.q')].map(q => {
    const id = q.querySelector('legend strong')?.textContent.trim();
    const visible = (el, checkOpacity = true) => el && el.getClientRects().length > 0 &&
      el.checkVisibility({ checkOpacity, checkVisibilityCSS: true });
    return { id, options: [...q.querySelectorAll('input[type=radio]')].filter(i =>
      i.name === `D${id?.split('.')[0]}-${id}` && !i.matches(':disabled') && visible(i, false) &&
      [...i.labels].some(label => visible(label))).map(i => i.value) };
  }));
  add('RoB 2', 'response options Y PY PN N NI', 'each question: ' + REF.rob2Resp.join(' '), rv,
    rv.length > 0 && rv.every(q => REF.rob2Ids.includes(q.id) && REF.rob2Resp.every(x => q.options.includes(x))));
  const anchors = [
    ['D1 best (random, concealed, no baseline problem) -> Low', { D1: { '1.1': 'Y', '1.2': 'Y', '1.3': 'N' } }, 'D1', 'low'],
    ['D1 worst (concealment No, baseline imbalance Yes) -> High', { D1: { '1.1': 'Y', '1.2': 'N', '1.3': 'Y' } }, 'D1', 'high'],
    ['D2 best (blinded, no deviations, appropriate analysis) -> Low', { D2: { '2.1': 'N', '2.2': 'N', '2.3': 'NA', '2.4': 'NA', '2.5': 'NA', '2.6': 'Y', '2.7': 'NA' } }, 'D2', 'low'],
    ['D3 best (data for all participants) -> Low', { D3: { '3.1': 'Y', '3.2': 'NA', '3.3': 'NA', '3.4': 'NA' } }, 'D3', 'low'],
    ['D4 best (appropriate method, no difference between groups, assessors blind) -> Low', { D4: { '4.1': 'N', '4.2': 'N', '4.3': 'N', '4.4': 'NA', '4.5': 'NA' } }, 'D4', 'low'],
    ['D4 inappropriate measurement method (4.1 Yes) -> High', { D4: { '4.1': 'Y', '4.2': 'N', '4.3': 'N', '4.4': 'NA', '4.5': 'NA' } }, 'D4', 'high'],
    ['D5 best (pre-specified, no selection) -> Low', { D5: { '5.1': 'Y', '5.2': 'N', '5.3': 'N' } }, 'D5', 'low'],
    ['D5 selected from multiple outcome measurements (5.2 Yes) -> High', { D5: { '5.1': 'Y', '5.2': 'Y', '5.3': 'N' } }, 'D5', 'high'],
  ];
  for (const [name, ans, d, want] of anchors) { const got = await pg.evaluate(a => window.__almRoB2(a), ans).catch(e => ({ err: String(e) })); add('RoB 2', 'rule: ' + name, want, got[d], got[d] === want); }
  const lowAll = { D1: 'low', D2: 'low', D3: 'low', D4: 'low', D5: 'low' };
  // overall rule through the hook: feed answers giving Low in all domains / one High
  const ALLLOW = { D1: { '1.1': 'Y', '1.2': 'Y', '1.3': 'N' }, D2: { '2.1': 'N', '2.2': 'N', '2.3': 'NA', '2.4': 'NA', '2.5': 'NA', '2.6': 'Y', '2.7': 'NA' }, D3: { '3.1': 'Y', '3.2': 'NA', '3.3': 'NA', '3.4': 'NA' }, D4: { '4.1': 'N', '4.2': 'N', '4.3': 'N', '4.4': 'NA', '4.5': 'NA' }, D5: { '5.1': 'Y', '5.2': 'N', '5.3': 'N' } };
  const o1 = await pg.evaluate(a => window.__almRoB2(a).overall, ALLLOW); add('RoB 2', 'rule: every domain Low -> overall Low', 'low', o1, o1 === 'low');
  const o2 = await pg.evaluate(a => window.__almRoB2(a).overall, { ...ALLLOW, D5: { '5.1': 'Y', '5.2': 'Y', '5.3': 'N' } }); add('RoB 2', 'rule: one domain High -> overall High', 'high', o2, o2 === 'high');
  await pg.close();
  // ---- QUADAS-2
  pg = await open('quadas-2'); t = await text(pg); const qid = ids(t);
  add('QUADAS-2', 'signalling questions (published: 11)', 11, qid.length, qid.length === 11);
  add('QUADAS-2', 'question ids equal the published ids', REF.quadasIds.join(' '), qid.join(' '), qid.join(' ') === REF.quadasIds.join(' '));
  const qa = await pg.evaluate(() => window.__almQuadas({ D1: { '1.1': 'Y', '1.2': 'Y', '1.3': 'Y' }, D2: { '2.1': 'Y', '2.2': 'Y' }, D3: { '3.1': 'Y', '3.2': 'Y' }, D4: { '4.1': 'Y', '4.2': 'Y', '4.3': 'Y', '4.4': 'Y' } }));
  add('QUADAS-2', 'rule: all signalling questions Yes -> Low in every domain', 'low x4',
    REF.quadasDomains.map(d => `${d}: ${qa?.[d] ?? 'missing'}`).join(' '),
    REF.quadasDomains.every(d => qa != null && Object.hasOwn(qa, d) && qa[d] === 'low'));
  for (const [d, qs] of [['D1', ['1.1', '1.2', '1.3']], ['D2', ['2.1', '2.2']], ['D3', ['3.1', '3.2']], ['D4', ['4.1', '4.2', '4.3', '4.4']]]) {
    const base = Object.fromEntries(qs.map(q => [q, 'Y'])); base[qs[0]] = 'N';
    const r = await pg.evaluate(a => window.__almQuadas(a), { [d]: base });
    add('QUADAS-2', `rule: a No answer in ${d} suggests High (guidance: risk of bias can be judged high)`, 'high', r[d], r[d] === 'high');
  }
  const appl = await pg.evaluate(() => [...document.querySelectorAll('select[data-judge="app"]')].map(s => ({
    domain: s.dataset.domain,
    usable: !s.matches(':disabled') && s.getClientRects().length > 0 && s.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }),
    options: [...s.options].filter(o => !o.disabled && o.value).map(o => o.value),
  })));
  add('QUADAS-2', 'applicability concerns offered for domains 1-3', 'D1 D2 D3: usable Low / High / Unclear selectors', appl,
    appl.length === REF.quadasApplicability.length && REF.quadasApplicability.every(d => {
      const controls = appl.filter(s => s.domain === d);
      return controls.length === 1 && controls[0].usable && ['low', 'high', 'unclear'].every(v => controls[0].options.includes(v));
    }));
  await pg.close();
  // ---- ROBINS-I and ROBINS-E
  for (const [name, p, dom, lev] of [['ROBINS-I', 'robins-i', REF.robinsIDomains, REF.robinsILevels], ['ROBINS-E', 'robins-e', REF.robinsEDomains, REF.robinsELevels]]) {
    pg = await open(p); t = await text(pg);
    const doms = [...t.matchAll(/^D(\d): (.+)$/gm)].map(m => m[2].toLowerCase());
    add(name, 'seven domains', 7, doms.length, doms.length === 7);
    add(name, 'domain names match the published domains', dom.join(' | '), doms.join(' | '), doms.length === 7 && dom.every((k, i) => doms[i].includes(k)));
    // Inspect output nodes, not explanatory prose. These constructed answer
    // probes check label vocabulary only, not the instrument's decision rules.
    const rendered = await pg.evaluate(() => {
      const labels = selector => [...document.querySelectorAll(selector)]
        .filter(el => el.getClientRects().length > 0 && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))
        .map(el => el.textContent.trim());
      const probes = ['Y', 'N'].map(answer => {
        document.querySelectorAll('input[type=radio]').forEach(i => i.checked = i.value === answer);
        document.querySelector('#btn-eval').click();
        return { answer, judgments: labels('#summary .chip') };
      });
      return { legend: labels('#traffic circle[r="7"] + text'), probes };
    });
    const expectedLegend = [...lev, 'No information'];
    add(name, 'judgement names ' + lev.join(' / '), lev.join(' / '), rendered,
      rendered.legend.length === expectedLegend.length && rendered.legend.every((l, i) => l === expectedLegend[i]) &&
      rendered.probes.every(p => p.judgments.length === 8 && p.judgments.every(l => lev.includes(l))));
    const simplified = /simplified|adapted/i.test(t); add(name, 'states that its rule is a simplification (the published tool has no algorithm in this form)', 'stated', simplified ? 'stated' : 'not stated', simplified);
    await pg.close();
  }
  // ---- CERQual
  pg = await open('cerqual'); t = (await text(pg)).toLowerCase();
  const cc = REF.cerqualComponents.filter(c => t.includes(c)); add('GRADE-CERQual', 'four components named', 4, cc.length, cc.length === 4);
  const optn = await pg.evaluate(() => [...document.querySelectorAll('select')].slice(0, 1).map(s => [...s.options].map(o => o.textContent.trim()))[0] || []);
  add('GRADE-CERQual', 'component concern levels: no or very minor / minor / moderate / serious', REF.cerqualConcern.join(' | '), optn.join(' | '), optn.join('|').toLowerCase() === REF.cerqualConcern.join('|').toLowerCase());
  const cf = REF.cerqualConfidence.filter(c => new RegExp('\\b' + c + '\\b', 'i').test(t)); add('GRADE-CERQual', 'overall confidence levels High / Moderate / Low / Very low', 4, cf.length, cf.length === 4);
  const cite = /2018/.test(t); add('GRADE-CERQual', 'cites the 2018 papers', 'yes', cite ? 'yes' : 'no', cite);
  await pg.close();
  // ---- PRISMA 2020 checklist, PRISMA-NMA
  pg = await open('prisma-checklist');
  const pid = await pg.evaluate(() => [...document.querySelectorAll('select[data-field="status"]')].map(s => s.dataset.num));
  add('PRISMA 2020 checklist', 'items 1-27 present (published: 27 items, 42 with sub-items)', REF.prisma2020Ids.join(' '), pid.join(' '),
    pid.length === REF.prisma2020Ids.length && new Set(pid).size === pid.length && REF.prisma2020Ids.every(id => pid.includes(id)));
  await pg.close();
  pg = await open('prisma-nma'); t = await text(pg);
  const m = t.match(/(\d+)\s*\/\s*(\d+)\s+items filled/); const tot = m ? +m[2] : null;
  add('PRISMA-NMA checklist', 'item count (published: 32 = items 1-27 + S1-S5)', REF.prismaNmaItems, tot, tot === 32);
  const s5 = ['S1', 'S2', 'S3', 'S4', 'S5'].filter(s => new RegExp('^' + s + '\\s*$', 'm').test(t)); add('PRISMA-NMA checklist', 'items S1-S5 present', 5, s5.length, s5.length === 5);
  await pg.close();
  // ---- traffic light symbols
  pg = await open('rob-traffic-light');
  // Constructed probe row, in rating order, independent of the page's example data.
  await pg.locator('#f-domains').fill('Low, Some concerns, High');
  await pg.locator('#f-data').fill('Palette probe, low, some, high');
  await pg.locator('#f-view').selectOption('tl');
  const marks = await pg.evaluate(() => {
    const visible = el => el && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
      el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0;
    return [...document.querySelectorAll('#svg-host circle')].map(c => {
      const label = c.nextElementSibling;
      return {
        symbol: visible(c) && label?.matches('text') && visible(label) ? label.textContent.trim() : null,
        colour: visible(c) ? getComputedStyle(c).fill : null,
      };
    });
  });
  const symbols = marks.map(m => m.symbol);
  const norm = s => (s === '×' || s === 'x' || s === 'X') ? 'x' : (s === '\u2212' || s === '\u2013') ? '-' : s;
  for (const [i, k] of ['low', 'some', 'high'].entries()) add('Traffic light (robvis)', `symbol for ${k} (robvis: ${REF.robvis[k]})`, REF.robvis[k], symbols[i] ?? 'not found', symbols.length === 3 && norm(symbols[i]) === REF.robvis[k]);
  const colours = marks.map(m => m.colour);
  const palette = Object.values(REF.robvisColours).map(hex => 'rgb(' + hex.slice(1).match(/../g).map(v => parseInt(v, 16)).join(', ') + ')');
  add('Traffic light (robvis)', 'colours green / yellow / red', palette.join(' / '), colours.join(' / '), colours.length === palette.length && palette.every((colour, i) => colours[i] === colour));
  await pg.close();
  // ---- visible flow diagram labels (PRISMA2020 template), excluding form prose
  pg = await open('prisma-flow');
  const flowLabels = await pg.evaluate(() => [...document.querySelectorAll('#svg-host svg text')]
    .filter(el => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
      el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0)
    .map(el => el.textContent.trim().toLowerCase()));
  for (const bx of REF.flowBoxes) {
    const present = flowLabels.some(label => label === bx.toLowerCase() || label.startsWith(bx.toLowerCase() + ':') || label.startsWith(bx.toLowerCase() + ' ('));
    add('PRISMA flow (PRISMA2020)', `visible SVG label "${bx}"`, 'present', present ? 'present' : 'absent', present);
  }
  await pg.close();
  // ---- thematic synthesis
  pg = await open('thematic-synthesis'); t = (await text(pg)).toLowerCase();
  for (const s of REF.thomasHarden) add('Thematic synthesis (Thomas & Harden 2008)', `stage "${s}" named`, 'present', t.includes(s) ? 'present' : 'absent', t.includes(s));
  await pg.close();
  await b.close();
  fs.writeFileSync(out, JSON.stringify(R, null, 1));
  const by = {}; for (const r of R) { (by[r.instrument] ??= { checks: 0, departures: 0 }); by[r.instrument].checks++; if (!r.pass) by[r.instrument].departures++; }
  console.table(by); console.log('total', R.length, 'departures', R.filter(r => !r.pass).length);
})();
