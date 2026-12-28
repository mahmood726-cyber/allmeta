const path = require('node:path');
const {Browser} = require(path.resolve(__dirname,'../../hub/shared/tests/node_modules/playwright-core/lib/client/browser.js'));
const origin = new URL(process.env.ALM_BASE_URL).origin;
// The legacy HTA smoke suite hardcodes file://. Run those same checks over this checkout's HTTP server.
if(process.env.ALM_LEGACY_HTTP==='1') {
  const {Page} = require(path.resolve(__dirname,'../../hub/shared/tests/node_modules/playwright-core/lib/client/page.js'));
  const goto = Page.prototype.goto;
  Page.prototype.goto = function(url,options) {
    return goto.call(this, url.startsWith('file:') && /\/HTA\/index.html$/i.test(url) ? origin+'/HTA/index.html' : url,options);
  };
}
for(const key of ['newContext','_newContextForReuse']) {
  const original = Browser.prototype[key];
  if(!original) continue;
  Browser.prototype[key] = async function(...args) {
    const context = await original.apply(this,args);
    await context.route('**/*',route => {
      const url = new URL(route.request().url());
      return url.origin===origin ? route.continue() : route.abort();
    });
    return context;
  };
}
