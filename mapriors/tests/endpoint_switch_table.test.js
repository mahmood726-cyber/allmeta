// node mapriors/tests/endpoint_switch_table.test.js [page]
// Requirement: the data table always has the columns of the selected endpoint type, and its header names the inputs
// under it. Before this test the "Endpoint Type" select only called sync(): after choosing Continuous the binary rows
// (events, n) stayed, were silently ignored ("0 studies"), and the header kept "Events | N | Rate" even over new
// Mean / SD / N rows; a continuous CSV or JSON file imported while the page was binary (and the reverse) left the
// header of the other type above the imported rows.
// Checks in real Chromium: after each switch or import, header cell i names the input in column i of every row;
// switching keeps each row's trial name and N (the fields both types share), and a switch back restores the layout.
// Needs Playwright for Node (playwright or playwright-core; PLAYWRIGHT_CORE=<path> to choose, CHROME=<exe> optional).
// If it is missing the test exits 2 (BLOCKED), never 0.
'use strict';
const path = require('path'), { pathToFileURL } = require('url');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
let chromium;
for (const m of [process.env.PLAYWRIGHT_CORE, 'playwright-core', 'playwright'].filter(Boolean)) {
  try { chromium = require(m).chromium; break; } catch (e) { /* try the next one */ }
}
if (!chromium) { console.error('BLOCKED: neither playwright-core nor playwright found (set PLAYWRIGHT_CORE)'); process.exit(2); }

const LABEL = { trial: 'Trial', events: 'Events', n: 'N', mean: 'Mean', sd: 'SD' };
(async () => {
  let browser;
  try { browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}); }
  catch (e) { console.error('BLOCKED: Chromium did not launch: ' + String(e.message).split('\n')[0]); process.exit(2); }
  let pass = 0, fail = 0;
  const p = await browser.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  p.on('dialog', d => { errors.push('dialog: ' + d.message()); d.dismiss(); });
  await p.route(/^(https?|wss?):/, r => r.abort());
  await p.goto(pathToFileURL(page).href);
  await p.waitForFunction(() => typeof mapResult !== 'undefined' && mapResult && mapResult.engine, null, { timeout: 600000 });
  const table = () => p.evaluate(() => ({
    head: [...document.querySelectorAll('#dataHead th')].map(th => th.textContent.trim()),
    rows: [...document.querySelectorAll('#dataBody tr')].map(tr => [...tr.children].map(td => {
      const i = td.querySelector('input[data-f]'); return i ? { f: i.dataset.f, v: i.value } : null; })),
    studies: studies.length }));
  const check = async (name, fn) => {
    try { await fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ' :: ' + e.message); }
  };
  const aligned = t => {
    const bad = [];
    t.rows.forEach((cells, r) => cells.forEach((c, i) => { if (c && t.head[i] !== LABEL[c.f]) bad.push('row ' + (r + 1) + ' column ' + (i + 1) + ': header "' + t.head[i] + '" over input ' + c.f); }));
    if (!t.rows.length) bad.push('no rows');
    return bad;
  };
  const fields = t => t.rows.map(cells => cells.filter(Boolean).map(c => c.f).join(','));

  const demo = await table();   // the Crohn's demo: 8 binary rows
  await check('E1 choosing Continuous: header Trial | Mean | SD | N names every row\'s inputs; trial names and N kept', async () => {
    await p.selectOption('#endpointType', 'continuous');
    const t = await table(), bad = aligned(t);
    if (fields(t).some(f => f !== 'trial,mean,sd,n')) bad.push('row inputs ' + JSON.stringify(fields(t)));
    const kept = t.rows.map(c => [c[1] && c[1].v, c.find(x => x && x.f === 'n')?.v]);
    const want = demo.rows.map(c => [c[1].v, c.find(x => x && x.f === 'n').v]);
    if (JSON.stringify(kept) !== JSON.stringify(want)) bad.push('trial/N ' + JSON.stringify(kept) + ' expected ' + JSON.stringify(want));
    if (bad.length) throw new Error(bad.join('; '));
  });
  await check('E2 a new row after the switch sits under the right header', async () => {
    await p.evaluate(() => { clearAll(); addRow({ trial: 'X', mean: 1.5, sd: 1, n: 20 }); });
    const t = await table(), bad = aligned(t);
    if (t.studies !== 1) bad.push(t.studies + ' studies');
    if (bad.length) throw new Error(bad.join('; '));
  });
  await check('E3 choosing Binary again: header Trial | Events | N | Rate; rows events/n', async () => {
    await p.selectOption('#endpointType', 'binary');
    const t = await table(), bad = aligned(t);
    if (fields(t).some(f => f !== 'trial,events,n')) bad.push('row inputs ' + JSON.stringify(fields(t)));
    if (bad.length) throw new Error(bad.join('; '));
  });
  await check('E4 continuous CSV imported while the page is binary: header matches the imported rows', async () => {
    await p.selectOption('#endpointType', 'binary');
    await p.evaluate(() => parseCSVAndLoad('study,mean,sd,n\nA,5.2,2.1,121\nB,4.8,2.3,123\n', 't.csv'));
    const t = await table(), bad = aligned(t);
    if (t.studies !== 2) bad.push(t.studies + ' studies');
    if (bad.length) throw new Error(bad.join('; '));
  });
  await check('E5 binary JSON imported while the page is continuous: header matches the imported rows', async () => {
    await p.evaluate(() => { document.getElementById('endpointType').value = 'continuous'; renderHeader(); clearAll(); });
    await p.evaluate(() => new Promise(res => {
      const file = new File([JSON.stringify([{ study: 'A', events: 10, n: 80 }, { study: 'B', events: 14, n: 90 }])], 'd.json');
      const orig = announce; announce = m => { announce = orig; orig(m); res(); };
      importJSON({ target: { files: [file], value: '' } });
    }));
    const t = await table(), bad = aligned(t);
    if (t.studies !== 2) bad.push(t.studies + ' studies');
    if (bad.length) throw new Error(bad.join('; '));
  });
  // Codex review of #839: a switch and a switch back must not delete what was entered (main kept the rows' values).
  await check('E7 Binary -> Continuous -> Binary keeps events; Continuous -> Binary -> Continuous keeps mean and SD', async () => {
    const bad = [];
    await p.evaluate(() => { document.getElementById('endpointType').value = 'binary'; renderHeader(); clearAll(); addRow({ trial: 'A', events: 10, n: 80 }); sync(); });
    await p.selectOption('#endpointType', 'continuous');
    await p.selectOption('#endpointType', 'binary');
    let t = await table();
    const row = t.rows[0].filter(Boolean).map(c => c.f + '=' + c.v).join(',');
    if (row !== 'trial=A,events=10,n=80') bad.push('binary round trip: ' + row);
    if (t.studies !== 1) bad.push('binary round trip: ' + t.studies + ' studies');
    await p.evaluate(() => { document.getElementById('endpointType').value = 'continuous'; renderHeader(); clearAll(); addRow({ trial: 'B', mean: 5.2, sd: 2.1, n: 121 }); sync(); });
    await p.selectOption('#endpointType', 'binary');
    await p.selectOption('#endpointType', 'continuous');
    t = await table();
    const row2 = t.rows[0].filter(Boolean).map(c => c.f + '=' + c.v).join(',');
    if (row2 !== 'trial=B,mean=5.2,sd=2.1,n=121') bad.push('continuous round trip: ' + row2);
    if (t.studies !== 1) bad.push('continuous round trip: ' + t.studies + ' studies');
    if (bad.length) throw new Error(bad.join('; '));
  });
  await check('E6 no page errors or dialogs', async () => { if (errors.length) throw new Error(errors.join(' | ')); });
  await browser.close();
  console.log(pass + '/' + (pass + fail) + ' passed; page=' + page);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
