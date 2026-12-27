/**
 * appraisal-handoff.spec.mjs — B12 "passed to the traffic-light page without
 * being typed again". rob2 / robins-i / robins-e can "Send to traffic-light"
 * (local, versioned key appraisal-ratings-v1, study label required) and
 * rob-traffic-light can "Load from appraisal pages" and says what it loaded.
 * Each of the three pages also exports / restores one assessment as JSON.
 * No judgement algorithm is exercised or changed here beyond reading the
 * verdict the page itself shows.
 */
import { test, expect } from '@playwright/test';
const BASE = (process.env.ALM_BASE_URL || 'http://127.0.0.1:8088').replace(/\/+$/, '');
const KEY = 'appraisal-ratings-v1';

// All-low RoB 2 answer set (the same constructed oracle rob2-behavior.spec.mjs pins).
const ROB2_LOW = {
  D1: { '1.1': 'Y', '1.2': 'Y', '1.3': 'N' },
  D2: { '2.1': 'N', '2.2': 'N', '2.3': 'N', '2.4': 'N', '2.5': 'N', '2.6': 'Y', '2.7': 'N' },
  D3: { '3.1': 'Y', '3.2': 'N', '3.3': 'Y', '3.4': 'Y' },
  D4: { '4.1': 'N', '4.2': 'N', '4.3': 'N', '4.4': 'N', '4.5': 'N' },
  D5: { '5.1': 'Y', '5.2': 'N', '5.3': 'N' },
};

async function answer(page, answers) {
  for (const [d, qs] of Object.entries(answers)) {
    for (const [q, v] of Object.entries(qs)) {
      await page.locator(`input[name="${d}-${q}"][value="${v}"]`).evaluate((el) => el.click());
    }
  }
}
const stored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), KEY);

for (const [slug, tool] of [['rob2', 'rob2'], ['robins-i', 'robins-i'], ['robins-e', 'robins-e']]) {
  test.describe(slug + ' hand-off', () => {
    test('has Send / Export / Import controls and a study-label field', async ({ page }) => {
      await page.goto(`${BASE}/${slug}/`);
      await expect(page.locator('#ah-study')).toBeVisible();
      await expect(page.locator('#ah-send')).toHaveText(/Send to traffic-light/);
      await expect(page.locator('#ah-export')).toBeVisible();
      await expect(page.locator('#ah-import')).toBeVisible();
    });

    test('refuses an empty study label and stores nothing', async ({ page }) => {
      await page.goto(`${BASE}/${slug}/`);
      await answer(page, slug === 'rob2' ? ROB2_LOW : { D1: { '1.1': 'N' } });
      await page.locator('#ah-send').click();
      await expect(page.locator('#ah-status')).toContainText(/study label/i);
      expect(await stored(page)).toBeNull();
      await page.locator('#ah-study').fill('   ');
      await page.locator('#ah-send').click();
      expect(await stored(page)).toBeNull();
    });

    test('refuses to send when no domain has been judged', async ({ page }) => {
      await page.goto(`${BASE}/${slug}/`);
      await page.locator('#ah-study').fill('Smith 2018');
      await page.locator('#ah-send').click();
      await expect(page.locator('#ah-status')).toContainText(/No domain has a judgement/i);
      expect(await stored(page)).toBeNull();
    });
  });
}

test.describe('rob2 -> traffic-light', () => {
  test('sent judgement is stored versioned, local, and loads into the traffic-light page with a report', async ({ page }) => {
    await page.goto(`${BASE}/rob2/`);
    await answer(page, ROB2_LOW);
    await page.locator('#ah-study').fill('Smith 2018');
    await page.locator('#ah-send').click();
    await expect(page.locator('#ah-status')).toContainText(/Sent RoB 2 assessment "Smith 2018"/);
    const s = await stored(page);
    expect(s.schema).toBe(KEY);
    expect(s.entries).toHaveLength(1);
    const e = s.entries[0];
    expect(e.tool).toBe('rob2');
    expect(e.study).toBe('Smith 2018');
    expect(e.domains.map((d) => d.rating)).toEqual(['low', 'low', 'low', 'low', 'low']);
    expect(e.overall.rating).toBe('low');
    expect(Date.parse(e.savedAt)).toBeGreaterThan(0);

    // second study (D1 not concealed -> High overall) from the same page, same origin storage
    await page.locator('input[name="D1-1.2"][value="N"]').evaluate((el) => el.click());
    await page.locator('#ah-study').fill('Jones 2019');
    await page.locator('#ah-send').click();
    // re-sending the same label updates, not duplicates
    await page.locator('#ah-send').click();
    expect((await stored(page)).entries).toHaveLength(2);

    await page.goto(`${BASE}/rob-traffic-light/`);
    await page.locator('#btn-load-appraisal').click();
    await expect(page.locator('#appraisal-report')).toContainText(/Loaded 2 RoB 2 assessments/);
    await expect(page.locator('#appraisal-report')).toContainText(/Smith 2018/);
    const data = await page.inputValue('#f-data');
    expect(data).toContain('Smith 2018, low, low, low, low, low, low');
    expect(data).toContain('Jones 2019, high, low, low, low, low, high');
    expect(await page.inputValue('#f-domains')).toMatch(/^D1: Randomization process, .*, Overall$/);
    // the plot actually drew two study rows
    expect(await page.locator('#svg-host svg circle[r="12"]').count()).toBeGreaterThanOrEqual(12);
  });

  test('loading with nothing sent says so and changes nothing', async ({ page }) => {
    await page.goto(`${BASE}/rob-traffic-light/`);
    const before = await page.inputValue('#f-data');
    await page.locator('#btn-load-appraisal').click();
    await expect(page.locator('#appraisal-report')).toContainText(/Nothing loaded/);
    expect(await page.inputValue('#f-data')).toBe(before);
  });

  test('a corrupt stored hand-off is reported, not thrown', async ({ page }) => {
    await page.goto(`${BASE}/rob-traffic-light/`);
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.evaluate((k) => localStorage.setItem(k, '{not json'), KEY);
    await page.locator('#btn-load-appraisal').click();
    await expect(page.locator('#appraisal-report')).toContainText(/Nothing loaded/);
    expect(errs).toEqual([]);
  });

  test('does not overwrite typed rows under a different domain layout', async ({ page }) => {
    await page.goto(`${BASE}/robins-i/`);
    await answer(page, { D1: { '1.1': 'N' } });
    await page.locator('#ah-study').fill('Lee 2020');
    await page.locator('#ah-send').click();
    await page.goto(`${BASE}/rob-traffic-light/`);
    await page.fill('#f-data', 'My own row, low, low, low, low, low, low');
    await page.locator('#btn-load-appraisal').click();
    await expect(page.locator('#appraisal-report')).toContainText(/not loaded|Reset|clear/i);
    expect(await page.inputValue('#f-data')).toBe('My own row, low, low, low, low, low, low');
  });
});

test.describe('robins-i / robins-e -> traffic-light', () => {
  test('ROBINS-I keeps its own four levels on the plot', async ({ page }) => {
    await page.goto(`${BASE}/robins-i/`);
    // D1 "no important confounding" -> Low (page's own rule); D2 critical via 2.4=Y
    await answer(page, { D1: { '1.1': 'N' }, D2: { '2.1': 'N', '2.2': 'Y', '2.3': 'Y', '2.4': 'Y' } });
    await page.locator('#ah-study').fill('Lee 2020');
    await page.locator('#ah-send').click();
    const e = (await stored(page)).entries[0];
    expect(e.tool).toBe('robins-i');
    expect(e.domains[0].judgement).toBe('Low');
    expect(e.domains[1].judgement).toBe('Critical');
    expect(e.domains[1].rating).toBe('high');
    expect(e.domains[2].rating).toBe('unclear'); // unanswered -> No information
    await page.goto(`${BASE}/rob-traffic-light/`);
    await page.locator('#btn-load-appraisal').click();
    await expect(page.locator('#appraisal-report')).toContainText(/Loaded 1 ROBINS-I assessment/);
    expect(await page.inputValue('#f-tool')).toBe('robins-i');
    expect(await page.inputValue('#f-data')).toContain('Lee 2020, low, critical, no information');
    await expect(page.locator('#warn-banner')).not.toContainText(/unrecognized|drawn as/);
    // robvis: Low, then Critical in its own colour
    await expect(page.locator('#svg-host svg circle[r="12"][fill="#820000"]').first()).toBeAttached();
  });

  test('ROBINS-E send works and a second tool is named, not silently merged', async ({ page }) => {
    await page.goto(`${BASE}/robins-e/`);
    await answer(page, { D2: { '2.1': 'Y', '2.2': 'Y', '2.3': 'N' } });
    await page.locator('#ah-study').fill('Khan 2022');
    await page.locator('#ah-send').click();
    await page.goto(`${BASE}/robins-i/`);
    await answer(page, { D1: { '1.1': 'N' } });
    await page.locator('#ah-study').fill('Lee 2020');
    await page.locator('#ah-send').click();
    await page.goto(`${BASE}/rob-traffic-light/`);
    await page.locator('#btn-load-appraisal').click();
    // most recent tool (ROBINS-I) loads; ROBINS-E is named as waiting
    await expect(page.locator('#appraisal-report')).toContainText(/Loaded 1 ROBINS-I/);
    await expect(page.locator('#appraisal-report')).toContainText(/ROBINS-E/);
    await page.selectOption('#f-appraisal-tool', 'robins-e');
    await page.fill('#f-data', '');
    await page.locator('#btn-load-appraisal').click();
    await expect(page.locator('#appraisal-report')).toContainText(/Loaded 1 ROBINS-E/);
    expect(await page.inputValue('#f-data')).toContain('Khan 2022');
  });
});

test.describe('loading beside typed rows', () => {
  const entry = (tool, study, names, words, overall) => ({
    tool, study, savedAt: '2026-01-01T00:00:00.000Z',
    domains: names.map((name, i) => ({ id: 'D' + (i + 1), name, judgement: words[i], rating: 'unclear' })),
    overall: { judgement: overall, rating: 'unclear' },
  });
  const R2 = ['D1: Randomization process', 'D2: Deviations', 'D3: Missing', 'D4: Measurement', 'D5: Selection'];
  const RE = ['D1: Confounding', 'D2: Exposure', 'D3: Selection', 'D4: Post-exposure', 'D5: Missing', 'D6: Outcome', 'D7: Reported result'];
  const put = async (page, entries) => {
    await page.goto(`${BASE}/rob-traffic-light/`);
    await page.evaluate(([k, e]) => localStorage.setItem(k, JSON.stringify({ schema: k, entries: e })), [KEY, entries]);
    await page.reload();
  };
  const low = Array(5).fill('Low');

  test('rows typed under the default headers stay, and a label with a comma is matched', async ({ page }) => {
    await put(page, [entry('rob2', 'Smith, 2018', R2, ['Low', 'Some concerns', 'Low', 'High', 'Not judged'], 'High')]);
    await page.fill('#f-data', '# mine\nSmith, 2018, high, high, high, high, high, high\nJones 2019, low, low, low, low, low, low');
    await page.locator('#btn-load-appraisal').click();
    await expect(page.locator('#appraisal-report')).toContainText('Added to the 1 row(s) already typed (1 with the same study label replaced)');
    expect(await page.inputValue('#f-data')).toBe('# mine\nJones 2019, low, low, low, low, low, low\nSmith, 2018, low, some concerns, low, high, unclear, high');
    await expect(page.locator('#warn-banner')).not.toContainText('Line');
    // loading again changes nothing
    const once = await page.inputValue('#f-data');
    await page.locator('#btn-load-appraisal').click();
    expect(await page.inputValue('#f-data')).toBe(once);
  });

  test('a label with several commas is the same study typed or sent, and commented-out rows stay', async ({ page }) => {
    await put(page, [entry('rob2', 'Smith, Jones, 2018', R2, low, 'High'), entry('rob2', 'Low, 2018, H2', R2, low, 'High')]);
    await page.fill('#f-data', 'Smith, Jones, 2018, low, low, low, low, low, low');
    await page.locator('#btn-load-appraisal').click();
    await expect(page.locator('#appraisal-report')).toContainText('(1 with the same study label replaced)');
    const rows = (await page.inputValue('#f-data')).split('\n');
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.endsWith(', high'))).toBe(true);

    await page.fill('#f-data', '# Jones 2019, low, low, low, low, low, low');
    await page.locator('#btn-load-appraisal').click();
    expect((await page.inputValue('#f-data')).split('\n')).toEqual(['# Jones 2019, low, low, low, low, low, low', ...rows]);
  });

  test('typed rows of the other tool are left alone even when the headers are the same', async ({ page }) => {
    await put(page, [entry('rob2', 'Smith 2018', R2, low, 'Low')]);
    await page.selectOption('#f-tool', 'robins-i');
    await page.fill('#f-domains', R2.concat('Overall').join(', '));
    await page.fill('#f-data', 'Mine, serious, low, low, low, low, serious');
    await page.locator('#btn-load-appraisal').click();
    await expect(page.locator('#appraisal-report')).toContainText(/Nothing loaded/);
    expect(await page.inputValue('#f-data')).toBe('Mine, serious, low, low, low, low, serious');
    expect(await page.inputValue('#f-tool')).toBe('robins-i');
  });

  test('ROBINS-E Very high is drawn as High and named', async ({ page }) => {
    await put(page, [entry('robins-e', 'Khan 2022', RE, ['Very high', 'High', 'Low', 'Low', 'Low', 'Low', 'No information'], 'Very high')]);
    await page.locator('#btn-load-appraisal').click();
    await expect(page.locator('#appraisal-report')).toContainText('2 Very high judgements are drawn as High');
    expect(await page.inputValue('#f-tool')).toBe('rob2');
    expect(await page.inputValue('#f-data')).toBe('Khan 2022, very high, high, low, low, low, low, no information, very high');
    expect(await page.inputValue('#f-title')).toBe('ROBINS-E assessments');
    await expect(page.locator('#warn-banner')).toContainText('no separate Very high level');
  });

  test('sent assessments are removed only on a second click, and the rows stay', async ({ page }) => {
    await put(page, [entry('rob2', 'Smith 2018', R2, low, 'Low')]);
    await page.locator('#btn-load-appraisal').click();
    const rows = await page.inputValue('#f-data');
    await page.locator('#btn-forget-appraisal').click();
    expect((await stored(page)).entries).toHaveLength(1);
    await page.locator('#btn-forget-appraisal').click();
    expect(await stored(page)).toBeNull();
    await expect(page.locator('#appraisal-report')).toContainText('Removed 1 sent assessment(s)');
    expect(await page.inputValue('#f-data')).toBe(rows);
  });
});

test('RoB 2: the reviewer\'s own judgements are sent and saved instead of the suggestions', async ({ page }, info) => {
  await page.goto(`${BASE}/rob2/`);
  await answer(page, ROB2_LOW);
  await page.selectOption('#man-D3', 'high');
  await page.locator('#ah-study').fill('Smith 2018');
  await page.locator('#ah-send').click();
  // D3, and the overall that follows from it
  await expect(page.locator('#ah-status')).toContainText("2 differ from the page's suggestion because of your own judgements");
  const e = (await stored(page)).entries[0];
  expect(e.domains[2]).toMatchObject({ judgement: 'High', suggested: 'Low' });
  expect(e.domains[0].suggested).toBeUndefined();
  expect(e.overall).toMatchObject({ judgement: 'High', suggested: 'Low' });

  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#ah-export').click()]);
  const file = info.outputPath('own.json');
  await dl.saveAs(file);
  await page.goto(`${BASE}/rob2/`);
  await page.selectOption('#man-D1', 'some');
  await page.setInputFiles('#ah-file', file);
  await expect(page.locator('#ah-status')).toContainText('your own judgements were put back');
  expect(await page.inputValue('#man-D3')).toBe('high');
  expect(await page.inputValue('#man-D1')).toBe('');
  await expect(page.locator('#consistency-issues')).toContainText('Missing outcome data: you judged High');
});

for (const [slug, tool, probe] of [
  ['rob2', 'rob2', { D1: { '1.1': 'Y', '1.2': 'Y', '1.3': 'N' } }],
  ['robins-i', 'robins-i', { D1: { '1.1': 'N' } }],
  ['robins-e', 'robins-e', { D2: { '2.1': 'Y', '2.2': 'Y', '2.3': 'N' } }],
]) {
  test.describe(slug + ' JSON export / restore', () => {
    test('export refuses empty label; export then import restores answers and judgements', async ({ page }) => {
      await page.goto(`${BASE}/${slug}/`);
      await answer(page, probe);
      await page.locator('#ah-export').click();
      await expect(page.locator('#ah-status')).toContainText(/study label/i);
      await page.locator('#ah-study').fill('Okafor 2023');
      const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#ah-export').click()]);
      const path = await dl.path();
      const fs = await import('node:fs');
      const obj = JSON.parse(fs.readFileSync(path, 'utf8'));
      expect(obj.schema).toBe('appraisal-assessment-v1');
      expect(obj.tool).toBe(tool);
      expect(obj.study).toBe('Okafor 2023');
      expect(Object.keys(obj.judgements)).toContain('overall');
      const d1 = Object.keys(probe)[0];
      for (const [q, v] of Object.entries(probe[d1])) expect(obj.answers[d1][q]).toBe(v);

      // fresh page, restore
      await page.goto(`${BASE}/${slug}/`);
      await page.setInputFiles('#ah-file', path);
      await expect(page.locator('#ah-status')).toContainText(/Restored/);
      expect(await page.inputValue('#ah-study')).toBe('Okafor 2023');
      for (const [q, v] of Object.entries(probe[d1])) {
        await expect(page.locator(`input[name="${d1}-${q}"][value="${v}"]`)).toBeChecked();
      }
      await expect(page.locator(`#dom-${d1} [data-verdict]`)).not.toHaveText('—');
    });

    test('import refuses another tool\'s file and non-assessment JSON', async ({ page }, info) => {
      const fs = await import('node:fs');
      const bad1 = info.outputPath('bad1.json'), bad2 = info.outputPath('bad2.json');
      fs.mkdirSync(info.outputDir, { recursive: true });
      fs.writeFileSync(bad1, JSON.stringify({ schema: 'appraisal-assessment-v1', tool: tool === 'rob2' ? 'robins-e' : 'rob2', study: 'X', answers: {} }));
      fs.writeFileSync(bad2, '{"hello":1}');
      await page.goto(`${BASE}/${slug}/`);
      await page.setInputFiles('#ah-file', bad1);
      await expect(page.locator('#ah-status')).toContainText(/not /i);
      await page.setInputFiles('#ah-file', bad2);
      await expect(page.locator('#ah-status')).toContainText(/Not an exported appraisal assessment/);
    });
  });
}
