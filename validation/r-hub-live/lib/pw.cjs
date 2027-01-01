// Open a page from the repo in headless Chromium and hand it to fn(page). playwright is resolved from PW_MODULE
// (a directory with node_modules/playwright) or the normal module path.
const path = require('path');
const pwPath = process.env.PW_MODULE ? require.resolve('playwright', { paths: [process.env.PW_MODULE] }) : 'playwright';
const { chromium } = require(pwPath);
exports.withPage = async function (rel, fn) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(String(e)));
    await page.goto('file://' + path.resolve(__dirname, '../../../', rel), { waitUntil: 'load' });
    const out = await fn(page);
    if (errs.length) console.error('page errors:', errs.join(' | '));
    return out;
  } finally { await browser.close(); }
};
