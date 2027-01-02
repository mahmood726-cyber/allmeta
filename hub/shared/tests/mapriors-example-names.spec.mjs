// mapriors examples: the built-in numbers are made up, so they must not carry the names of real trials.
// On main "Rationale-301 ctrl (2022)" had 24/152 responders; the published control arm had 18/338 (doi 10.1001/jamaoncol.2023.4003).
import { test, expect } from '@playwright/test';

test('examples say they are made up and name no real trial', async ({ page }) => {
  await page.goto('/mapriors/index.html');
  for (const which of ['crohns', 'uc', 'onco']) {
    await page.click('#exampleDropdownBtn');
    const item = page.locator(`#exampleDropdown button[onclick*="'${which}'"]`);
    await expect(item).toContainText('made-up data');
    await item.click();
    const names = await page.evaluate(() => studies.map(s => s.trial));
    expect(names.length).toBeGreaterThan(4);
    expect(names.join('; ')).not.toMatch(/ACT-|GEMINI|OCTAVE|UNIFI|ELEVATE|Keynote|Checkmate|Impower|Rationale|JUPITER/i);
  }
});
