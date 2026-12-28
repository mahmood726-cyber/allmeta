const fs = require('fs');
const path = require('path');
const {chromium} = require('../../hub/shared/tests/node_modules/playwright-core');
async function setup() {
  const base = process.env.ALM_BASE_URL;
  if (!base) throw Error('ALM_BASE_URL required');
  const browser = await chromium.launch({headless:true,args:['--disable-background-networking','--disable-component-update'],proxy:{server:'http://127.0.0.1:9',bypass:'127.0.0.1,localhost'}});
  const context = await browser.newContext({serviceWorkers:'block'});
  await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  const page = await context.newPage();
  const response = await page.goto(base+'/index.html');
  if(await response.text()!==fs.readFileSync(path.resolve(__dirname,'../../index.html'),'utf8')) throw Error('Wrong checkout');
  return {page,context,base,close:()=>browser.close()};
}
module.exports={setup};
