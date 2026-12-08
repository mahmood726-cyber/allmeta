// node mapriors/tests/csv_column_detect.test.js [page]
// Requirement: the CSV import maps a column to a field only when the header names that field: the whole header, or
// one word of it (words split at anything that is not a letter or digit), equals one of the field's names, or a
// field name of 4 or more letters occurs inside it. Before this test the fallback took ANY header that contained a
// field name as a substring, and the names include single letters ("r" and "x" for events, "n" for N): "trial" and
// "arm_mean" contain "r", so every continuous file with such a column was also read as binary, and loaded 0 rows on a
// page set to binary; "Mean" contains "n", so a file with an "N_total" column read N from the Mean column.
// Moved from #838 (closed: #553 fixes the same bug and lands instead); #553 passes all 7, main fails 5 of 7.
// Checks in real Chromium (parseCSVAndLoad, the function behind "Import CSV" and drag-and-drop): the studies loaded.
// Needs Playwright for Node (playwright or playwright-core; PLAYWRIGHT_CORE=<path>, CHROME=<exe> optional); exits 2
// (BLOCKED) if it is missing, never 0.
'use strict';
const path = require('path'), { pathToFileURL } = require('url');
const page = path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));
let chromium;
for (const m of [process.env.PLAYWRIGHT_CORE, 'playwright-core', 'playwright'].filter(Boolean)) {
  try { chromium = require(m).chromium; break; } catch (e) { /* try the next one */ }
}
if (!chromium) { console.error('BLOCKED: neither playwright-core nor playwright found (set PLAYWRIGHT_CORE)'); process.exit(2); }

// [name, endpoint type of the page before the import, CSV text, expected studies]
const CASES = [
  ['D1 "trial,mean,sd,n" on a binary page loads 2 continuous studies', 'binary', 'trial,mean,sd,n\nA,5.2,2.1,121\nB,4.8,2.3,123\n',
    [{ trial: 'A', mean: 5.2, sd: 2.1, n: 121 }, { trial: 'B', mean: 4.8, sd: 2.3, n: 123 }]],
  ['D2 "name,arm_mean,arm_sd,n" on a binary page loads 2 continuous studies', 'binary', 'name,arm_mean,arm_sd,n\nA,10.5,3.1,40\nB,11.0,2.9,52\n',
    [{ trial: 'A', mean: 10.5, sd: 3.1, n: 40 }, { trial: 'B', mean: 11, sd: 2.9, n: 52 }]],
  ['D3 "Study,Mean,SD,N_total": N is read from N_total, not from Mean', 'continuous', 'Study,Mean,SD,N_total\nA,5.2,2.1,121\nB,4.8,2.3,123\n',
    [{ trial: 'A', mean: 5.2, sd: 2.1, n: 121 }, { trial: 'B', mean: 4.8, sd: 2.3, n: 123 }]],
  ['D4 "trial;events_ctrl;n_ctrl" (words of a header) loads binary', 'continuous', 'trial;events_ctrl;n_ctrl\nA;12;80\nB;15;90\n',
    [{ trial: 'A', events: 12, n: 80 }, { trial: 'B', events: 15, n: 90 }]],
  ['D5 control: "Trial,Events,N" loads binary', 'continuous', 'Trial,Events,N\nA,12,80\nB,15,90\n',
    [{ trial: 'A', events: 12, n: 80 }, { trial: 'B', events: 15, n: 90 }]],
  ['D6 control: "study,mean,sd,n" on a binary page loads continuous', 'binary', 'study,mean,sd,n\nA,5.2,2.1,121\n',
    [{ trial: 'A', mean: 5.2, sd: 2.1, n: 121 }]],
  ['D7 "trial,n_events,n_total": one role per column, N from n_total, not from n_events', 'continuous', 'trial,n_events,n_total\nA,12,80\nB,15,90\n',
    [{ trial: 'A', events: 12, n: 80 }, { trial: 'B', events: 15, n: 90 }]],
];

(async () => {
  let browser;
  try { browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}); }
  catch (e) { console.error('BLOCKED: Chromium did not launch: ' + String(e.message).split('\n')[0]); process.exit(2); }
  const p = await browser.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  p.on('dialog', d => { errors.push('dialog: ' + d.message()); d.dismiss(); });
  await p.route(/^(https?|wss?):/, r => r.abort());
  await p.goto(pathToFileURL(page).href);
  await p.waitForFunction(() => typeof parseCSVAndLoad === 'function' && typeof mapResult !== 'undefined' && mapResult, null, { timeout: 600000 });
  let pass = 0, fail = 0;
  for (const [name, type, csv, want] of CASES) {
    errors.length = 0;
    const got = await p.evaluate(([type, csv]) => {
      document.getElementById('endpointType').value = type; renderHeader(); clearAll();
      parseCSVAndLoad(csv, 't.csv');
      return { type: getEndpointType(), studies: studies.map(s => s.events !== undefined
        ? { trial: s.trial, events: s.events, n: s.n } : { trial: s.trial, mean: s.mean, sd: s.sd, n: s.n }) };
    }, [type, csv]);
    const ok = JSON.stringify(got.studies) === JSON.stringify(want) && !errors.length;
    if (ok) pass++; else fail++;
    console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' :: page type ' + got.type + ', studies ' + JSON.stringify(got.studies) + (errors.length ? '; ' + errors.join(' | ') : '')));
  }
  await browser.close();
  console.log(pass + '/' + (pass + fail) + ' passed; page=' + page);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
