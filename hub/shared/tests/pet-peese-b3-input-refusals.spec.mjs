// [B3] pet-peese B11/B12: input that the page misread without a message.
//  - Decimal commas: "0,20 0,10" was split on commas and spaces, so the line became effect 0, SE 20
//    and a full analysis was shown.
//  - The PET significance threshold: 5 (a percentage typed as a number) was used as alpha = 5,
//    and 0 or an empty box silently became 0.10.
// Requirement: such input is refused with a message and nothing is computed; readable input in
// every accepted layout gives R's numbers (lm(yi ~ sei | vi, weights = 1/vi), confint(lm), fixed
// effect rma). R reference: pet-peese/validate/b3-input.R -> b3-input-r.json.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
const ALM_BASE_URL = (process.env.ALM_BASE_URL || 'http://localhost:8088').replace(/\/+$/, '');
const REF = JSON.parse(readFileSync(fileURLToPath(new URL('../../../pet-peese/validate/b3-input-r.json', import.meta.url)), 'utf-8'));
const yi = REF.yi, sei = REF.sei;

async function runWith(page, src, alpha) {
  await page.goto(ALM_BASE_URL + '/pet-peese/', { waitUntil: 'domcontentloaded' });
  await page.locator('#src').fill(src);
  if (alpha !== undefined) await page.locator('#alpha').fill(alpha);
  await page.locator('#btn-run').click();
}
const rowText = async (page, name) => (await page.locator('#res-body tr', { hasText: name }).first().innerText()).replace(/\s+/g, ' ');

test.describe('[B3] pet-peese refuses misread input', () => {
  test('B12: decimal-comma lines "0,20 0,10" are refused, never read as effect 0, SE 20', async ({ page }) => {
    await runWith(page, yi.map((y, i) => `${String(y).replace('.', ',')} ${String(sei[i]).replace('.', ',')}`).join('\n'));
    await expect(page.locator('#warn-slot')).toContainText('Refused');
    await expect(page.locator('#res-body')).not.toContainText('PET intercept');
    expect(await page.evaluate(() => window.__almValidatorStudies().length)).toBe(0);
  });

  test('text after a closing quote ("0.2"3) is refused, never read as 0.23', async ({ page }) => {
    await runWith(page, yi.map((y, i) => `${y}, ${sei[i]}`).join('\n') + '\n"0.2"3, 0.10');
    await expect(page.locator('#warn-slot')).toContainText('text after a closing quote');
    await expect(page.locator('#res-body')).not.toContainText('PET intercept');
  });

  test('B12: a threshold of 5 (a percentage) is refused, not used as alpha = 5', async ({ page }) => {
    await runWith(page, yi.map((y, i) => `${y}, ${sei[i]}`).join('\n'), '5');
    await expect(page.locator('#warn-slot')).toContainText('0.05');
    await expect(page.locator('#res-body')).not.toContainText('PET intercept');
    await expect(page.locator('#warn-slot')).not.toContainText('p < 5');
  });

  for (const bad of ['0', '']) {
    test(`B12: a threshold of "${bad}" is refused, not silently replaced by 0.10`, async ({ page }) => {
      await runWith(page, yi.map((y, i) => `${y}, ${sei[i]}`).join('\n'), bad);
      await expect(page.locator('#warn-slot')).toContainText('threshold');
      await expect(page.locator('#res-body')).not.toContainText('PET intercept');
    });
  }

  test('a refusal after a good run leaves no earlier result on the page', async ({ page }) => {
    await runWith(page, yi.map((y, i) => `${y}, ${sei[i]}`).join('\n'));
    await expect(page.locator('#res-body')).toContainText('PET intercept');
    await page.locator('#src').fill('0,20 0,10\n0,30 0,12\n0,25 0,09');
    await page.locator('#btn-run').click();
    await expect(page.locator('#res-body')).not.toContainText('PET intercept');
    await expect(page.locator('#funnel circle')).toHaveCount(0);
    expect(await page.evaluate(() => window.__almResults().k)).toBe(0);
  });

  // A first line with an empty or missing effect/SE is a data line, not a header: "NA,,Study A"
  // was skipped as a header and the run went on with the other studies (Codex review of #787).
  for (const first of ['NA,,Study A', ',NA,Study A', 'yi,,study']) {
    test(`a first line "${first}" is refused as data with values missing, never skipped as a header`, async ({ page }) => {
      await runWith(page, first + '\n' + yi.map((y, i) => `${y}, ${sei[i]}`).join('\n'));
      await expect(page.locator('#warn-slot')).toContainText('Line 1');
      await expect(page.locator('#warn-slot')).toContainText('missing');
      await expect(page.locator('#res-body')).not.toContainText('PET intercept');
    });
  }

  // "0,1<TAB>Smith": whole numbers joined by a bare comma under comma or space separation may be a
  // decimal comma; the page's stated input rule (#pet-input-rule) refuses them and names the line.
  // "0, 1<TAB>Smith" (comma and a space) is the unambiguous way to write effect 0, SE 1.
  test('"0,1<TAB>Smith" is refused as a possible decimal comma; "0, 1<TAB>Smith" is read', async ({ page }) => {
    await runWith(page, '0,1\tSmith\n' + yi.map((y, i) => `${y}, ${sei[i]}`).join('\n'));
    await expect(page.locator('#warn-slot')).toContainText('Line 1');
    await expect(page.locator('#res-body')).not.toContainText('PET intercept');
    await runWith(page, '0, 1\tSmith\n' + yi.map((y, i) => `${y}, ${sei[i]}`).join('\n'));
    await expect(page.locator('#res-body')).toContainText('PET intercept');
    const rows = await page.evaluate(() => window._almLastRows());
    expect(rows.length).toBe(yi.length + 1);
    expect([rows[0].te, rows[0].se]).toEqual([0, 1]);
  });

  // A quote problem on a header-like first line is refused, not skipped: '"Study label' with no
  // closing quote would otherwise let the quoted continuation be read as studies (Codex review).
  test('an unclosed quote on the first line is refused, not skipped as a header', async ({ page }) => {
    await runWith(page, '"Study label\n' + yi.map((y, i) => `${y} ${sei[i]}`).join('\n'));
    await expect(page.locator('#warn-slot')).toContainText('a quote is not closed');
    await expect(page.locator('#res-body')).not.toContainText('PET intercept');
  });

  test('a quoted decimal-comma SE after a space (0,20 "0,10") is refused, never read as effect 0, SE 20', async ({ page }) => {
    await runWith(page, yi.map((y, i) => `${String(y).replace('.', ',')} "${String(sei[i]).replace('.', ',')}"`).join('\n'));
    await expect(page.locator('#warn-slot')).toContainText('mixes decimal commas and spaces');
    await expect(page.locator('#res-body')).not.toContainText('PET intercept');
  });

  test('the PET -> PEESE switch rule, and how other pages differ, is stated next to the threshold', async ({ page }) => {
    await page.goto(ALM_BASE_URL + '/pet-peese/', { waitUntil: 'domcontentloaded' });
    const note = page.locator('#pet-switch-rule');
    await expect(note).toContainText("PEESE is chosen when the PET intercept's one-sided p-value");
    await expect(note).toContainText('t with k−2 df');
    await expect(note).toContainText('two-sided p-value at a fixed 0.05');
    await expect(note).toContainText('the pages can choose differently on the same data');
  });
});

// Readable layouts give R's numbers: comma, tab, space, and semicolon with decimal commas.
const LAYOUTS = {
  'comma': yi.map((y, i) => `${y}, ${sei[i]}`).join('\n'),
  'tab': yi.map((y, i) => `${y}\t${sei[i]}`).join('\n'),
  'space': yi.map((y, i) => `${y} ${sei[i]}`).join('\n'),
  'semicolon, decimal comma': yi.map((y, i) => `${String(y).replace('.', ',')};${String(sei[i]).replace('.', ',')}`).join('\n'),
  // A comment line may hold commas; it must not switch space-separated data to comma reading (Codex review of #787).
  'space, with a "# effect, SE" comment line': '# effect, SE\n' + yi.map((y, i) => `${y} ${sei[i]}`).join('\n'),
  // A quoted label that starts with a number is a label, not a shifted row (Codex review of #787).
  'comma with quoted label starting with a number': yi.map((y, i) => `${y},${sei[i]},"${2000 + i}, cohort ${i + 1}"`).join('\n'),
  'comma with quoted label': yi.map((y, i) => `${y}, ${sei[i]}, "Study ${i + 1}, ${2000 + i}"`).join('\n'),
  // A label after space-separated numbers may hold ";" or a tab; the separator comes from the
  // numbers, not the label (main read "0.2 0.1 Smith; Jones"; Codex review of #787).
  'space with unquoted ";" in the label': yi.map((y, i) => `${y} ${sei[i]} Smith; Jones ${2000 + i}`).join('\n'),
  'space with a tab in the label': yi.map((y, i) => `${y} ${sei[i]} Smith\t${2000 + i}`).join('\n'),
  'comma with unquoted ";" in the label': yi.map((y, i) => `${y},${sei[i]},Smith; Jones ${2000 + i}`).join('\n'),
  'non-breaking space with unquoted ";" in the label': yi.map((y, i) => `${y} ${sei[i]} Smith; Jones ${2000 + i}`).join('\n'),
  // '0,20<TAB>"0,10"' is tab-separated with decimal commas, never effect 0, SE 20 (Codex review of #787).
  'tab, decimal comma, quoted SE': yi.map((y, i) => `${String(y).replace('.', ',')}\t"${String(sei[i]).replace('.', ',')}"`).join('\n'),
};
const f3 = x => x.toFixed(3);
test.describe('[B3] pet-peese readable input matches R', () => {
  for (const [name, src] of Object.entries(LAYOUTS)) {
    test(`${name}: PET, PEESE and FE rows equal R to the displayed 3 decimals; conditional rule at alpha 0.10`, async ({ page }) => {
      await runWith(page, src, '0.10');
      const pet = await rowText(page, 'PET intercept'), peese = await rowText(page, 'PEESE intercept'), fe = await rowText(page, 'FE meta-analysis');
      expect(pet).toContain(`${f3(REF.pet.est)} ${f3(REF.pet.se)} [${f3(REF.pet.lo)}, ${f3(REF.pet.hi)}]`);
      expect(peese).toContain(`${f3(REF.peese.est)} ${f3(REF.peese.se)} [${f3(REF.peese.lo)}, ${f3(REF.peese.hi)}]`);
      expect(fe).toContain(`${f3(REF.fe.est)} ${f3(REF.fe.se)} [${f3(REF.fe.lo)}, ${f3(REF.fe.hi)}]`);
      // Full precision through the export object (same numbers the table rounds).
      const res = await page.evaluate(() => ({ pet: window._almLastPET(), peese: window._almLastPEESE(), fe: window._almLastFE() }));
      expect(Math.abs(res.pet.b0 - REF.pet.est)).toBeLessThan(1e-10);
      expect(Math.abs(res.pet.seB0 - REF.pet.se)).toBeLessThan(1e-10);
      expect(Math.abs(res.peese.b0 - REF.peese.est)).toBeLessThan(1e-10);
      expect(Math.abs(res.fe.mean - REF.fe.est)).toBeLessThan(1e-10);
      await expect(page.locator('#warn-slot')).toContainText(REF.conditional_at_0_10);
    });
  }
});
