// The controls of an R app in the page are visible before its Shiny session has started. A file chosen in that moment was
// sometimes never read (1 run in 8 on a busy machine: the outputs stayed empty for two minutes). A person is not that quick,
// so the tests wait until the server has answered every output once, here with "no file yet".
import { expect } from '@playwright/test';
export const shinyReady = (app) => expect.poll(() => app.locator('html').evaluate((h) => {
  const a = window.Shiny && Shiny.shinyapp;
  return !!a && a.isConnected() && Object.keys(a.$errors).length + Object.keys(a.$values).length > 0 && !h.classList.contains('shiny-busy');
}), { timeout: 120_000 }).toBe(true);
