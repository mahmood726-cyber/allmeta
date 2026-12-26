'use strict';
// Three-engine check of the Kaplan-Meier reconstructor (Chrome, Firefox, WebKit), through the page's own form.
//   node km-reconstructor/tests/engines.cjs <baseUrl> <outDir> [playwright-core path]
// Needs a static server for the repository root at <baseUrl> and Playwright's Firefox and WebKit builds
// (PLAYWRIGHT_BROWSERS_PATH); Chrome is the system install. For each engine it
//   1. enters every case of tests/fixtures/guyot-ipdfromkm.json and requires the page's IPD to equal
//      R IPDfromKM 0.1.10 (times within 1e-9, status exact; refusals must be refusals) and the median survfit's;
//   2. runs the built-in example with the default (Guyot) method and writes the page's own R check script
//      (AlmKmRVerify.buildScript) to <outDir>/<engine>-default.R, to be run in R (expected last line: MATCH n/n);
//   3. does the same with the heuristic method and the zero-survival + reported-total input (N must be 100).
// Prints one JSON summary per engine and exits 1 if any engine fails a check.
const fs = require('node:fs');
const path = require('node:path');
const [base, outDir, pwPath] = process.argv.slice(2);
const { chromium, firefox, webkit } = require(pwPath || 'playwright-core');
const FIX = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'guyot-ipdfromkm.json'), 'utf8'));
const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
const URL0 = base.replace(/\/+$/, '') + '/km-reconstructor/index.html';
fs.mkdirSync(outDir, { recursive: true });

async function enter(page, { curve, risk, tot, method, source, anchors }) {
  await page.selectOption('#km-method', method || 'guyot');
  await page.selectOption('#curve-source', source || 'digitized');
  await page.fill('#curve', curve);
  await page.evaluate((a) => { const el = document.getElementById('anchors'); if (el) el.value = a; }, anchors || '');
  await page.fill('#risk', risk);
  await page.fill('#tot-events', tot || '');
  await page.click('#btn-run');
  return page.evaluate(() => ({ last: window.__almLastKM(), st: window.__almKmLast,
    shown: { n: document.getElementById('c-n').textContent, ev: document.getElementById('c-ev').textContent,
      med: document.getElementById('c-median').textContent }, err: (document.getElementById('km-error') || {}).textContent || '' }));
}

(async () => {
  let bad = 0, ran = 0;
  const KNOWN = ['chrome', 'firefox', 'webkit'];
  const want = process.env.ENGINES ? process.env.ENGINES.split(',') : KNOWN;
  if (want.some(e => !KNOWN.includes(e))) { console.error('unknown engine in ENGINES: ' + want.join(',')); process.exit(2); }
  for (const [name, bt, opts] of [
    ['chrome', chromium, { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' }],
    ['firefox', firefox, {}], ['webkit', webkit, {}]]) {
    const res = { engine: name, checks: 0, pass: 0, fails: [] };
    const ok = (cond, what) => { res.checks++; if (cond) res.pass++; else res.fails.push(what); };
    if (!want.includes(name)) continue;
    ran++;
    const browser = await bt.launch({ headless: true, timeout: 900000, ...opts });
    res.version = browser.version();
    const page = await browser.newPage();
    page.setDefaultTimeout(600000); page.setDefaultNavigationTimeout(600000);   // slow, shared machines
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.goto(URL0);
    await page.waitForFunction(() => window.AlmKmGuyot && window.AlmKmRVerify);
    const defaults = await page.evaluate(() => ({ curve: document.getElementById('curve').value,
      risk: document.getElementById('risk').value }));
    for (const c of FIX.cases) {
      const r = await enter(page, { curve: c.curve_txt, risk: c.risk_txt, tot: c.tot_events });
      if (c.refused) { ok(r.last && r.last.refused, c.id + ': must refuse'); continue; }
      ok(r.last && !r.last.refused, c.id + ': refused');
      const ipd = (r.st && r.st.ipd) || [];
      ok(ipd.length === c.time.length, c.id + ': N ' + ipd.length + ' vs ' + c.time.length);
      ok(ipd.every((x, i) => near(x.time, c.time[i]) && x.event === c.status[i]), c.id + ': rows differ from IPDfromKM');
      ok(c.median == null ? !Number.isFinite(r.last.median_survival) : near(r.last.median_survival, c.median),
        c.id + ': median ' + r.last.median_survival + ' vs ' + c.median);
    }
    const d = await enter(page, { curve: defaults.curve, risk: defaults.risk });
    ok(d.shown.n === '200' && d.shown.ev === '81' && d.shown.med === '30.0', 'built-in example shows ' + JSON.stringify(d.shown));
    fs.writeFileSync(path.join(outDir, name + '-default.R'), await page.evaluate(() => AlmKmRVerify.buildScript()));
    const z = await enter(page, { curve: ['0, 1.0', '6, 0.4', '12, 0.0', '18, 0.0'].join('\n'),
      risk: ['0, 100', '6, 40', '12, 5', '18, 0'].join('\n'), tot: '95', method: 'heuristic' });
    ok(z.shown.n === '100' && z.shown.ev === '95', 'heuristic zero+total shows ' + JSON.stringify(z.shown));
    fs.writeFileSync(path.join(outDir, name + '-heuristic-zero95.R'), await page.evaluate(() => AlmKmRVerify.buildScript()));
    // B5 review round 2: invalid at-risk counts and a discarded registry anchor are refused (b5_input_refusals.test.cjs)
    const STEEP = ['0, 1', '1, 0.99', '2, 0.98', '3, 0.5', '4, 0.1', '5, 0.09', '6, 0.08', '7, 0.07', '8, 0.06'].join('\n');
    const neg = await enter(page, { curve: STEEP, risk: ['0, 100', '4, -5'].join('\n') });
    ok(neg.last && neg.last.refused && /at-risk/i.test(neg.err) && neg.shown.n === '—', 'negative at-risk not refused: ' + JSON.stringify(neg.shown) + ' ' + neg.err);
    const reg = await enter(page, { curve: '', anchors: STEEP, risk: '0, 100', source: 'registry' });
    ok(reg.last && reg.last.refused && /anchor/i.test(reg.err) && /\b3\b/.test(reg.err), 'discarded anchor not refused: ' + JSON.stringify(reg.shown) + ' ' + reg.err);
    const dig = await enter(page, { curve: STEEP, risk: '0, 100' });
    ok(dig.last && !dig.last.refused && dig.shown.n === '100', 'digitised steep curve: ' + JSON.stringify(dig.shown) + ' ' + dig.err);
    // review round 4: a reconstruction larger than the cohort at time 0 is refused (R IPDfromKM gives 32 from 29)
    const infl = await enter(page, { curve: ['0, 1', '1, 0.95', '2, 0.73', '3, 0.44', '4, 0.41', '5, 0.38', '6, 0.38', '7, 0.38'].join('\n'),
      risk: ['0, 29', '3, 7', '6, 0'].join('\n') });
    ok(infl.last && infl.last.refused && /29/.test(infl.err), 'cohort inflation not refused: ' + JSON.stringify(infl.shown) + ' ' + infl.err);
    // B5 follow-up: a cohort of 0 at time 0 is refused, not shown as N 0 (b5_cohort_zero.test.cjs; R IPDfromKM errors)
    for (const risk of [['0, 0', '4, 0'].join('\n'), '0, 0']) {
      const method = 'guyot';
      const z0 = await enter(page, { curve: STEEP, risk, method });
      ok(z0.last && z0.last.refused && /at-risk/i.test(z0.err) && z0.shown.n === '—' && z0.st == null,
        method + ': cohort 0 not refused: ' + JSON.stringify(z0.shown) + ' ' + z0.err);
    }
    // Codex review round 1 (b5_rcheck_stale_verdict.test.cjs): a Reconstruct clears an R-check verdict shown for
    // earlier inputs. WebR is stubbed in the page so the check is instant and offline; the real runner is restored.
    await enter(page, { curve: STEEP, risk: '0, 100', method: 'heuristic' });
    await page.evaluate(() => { window.__realWebR = window.AlmWebR;
      window.AlmWebR = { runR: async () => ({ ok: true, stdout: 'stub\nMATCH 5/5\n', versions: { R: 'stub' } }) }; });
    await page.click('#rv-run');
    await page.waitForFunction(() => /^MATCH 5\/5/.test(document.getElementById('rv-status').textContent));
    const before = await page.evaluate(() => ({ st: document.getElementById('rv-status').textContent, hidden: document.getElementById('rv-out').hidden }));
    const z1 = await enter(page, { curve: STEEP, risk: '0, 0', method: 'guyot' });
    const after = await page.evaluate(() => ({ st: document.getElementById('rv-status').textContent, hidden: document.getElementById('rv-out').hidden }));
    await page.evaluate(() => { window.AlmWebR = window.__realWebR; });
    ok(/^MATCH/.test(before.st) && before.hidden === false && z1.last && z1.last.refused &&
      !/MATCH|MISMATCH|NOT CHECKED/.test(after.st) && after.hidden === true,
      'R-check verdict not cleared by a refused Reconstruct: ' + JSON.stringify({ before, after }));
    ok(errs.length === 0, 'page errors: ' + errs.join('; '));
    await browser.close();
    if (res.fails.length) bad++;
    console.log(JSON.stringify(res));
  }
  if (!ran) { console.error('no engine ran'); process.exit(2); }
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
