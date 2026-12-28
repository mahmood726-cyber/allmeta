const path=require('node:path');
const {defineConfig}=require('../../hub/shared/tests/node_modules/@playwright/test');
const root=path.resolve(__dirname,'../..');
module.exports=defineConfig({
  testDir:root,testMatch:[
    '**/hub/shared/tests/*ipd*.spec.mjs','**/hub/shared/tests/built-apps-top-bar.spec.mjs',
    '**/tests/playwright/ipd-*.spec.mjs','**/tests/playwright/flagship-plot-rendering.spec.mjs',
    '**/tests/playwright/remaining-plots.spec.mjs','**/tests/playwright/remaining-runtime-plots.spec.mjs',
    '**/tests/playwright/secondary-plot-fidelity.spec.mjs'],
  grep:/IPD|ipd|examples are|covariate|advice|RoB|help|MASEM|moderator|forest|fitted|saved|landing links/i,
  timeout:60000,globalTimeout:240000,workers:2,retries:0,
  globalSetup:require.resolve('./checkout-check.cjs'),
  outputDir:path.join(__dirname,'browser-results'),reporter:[['list']],
  use:{baseURL:process.env.ALM_BASE_URL,viewport:{width:1280,height:900},
    serviceWorkers:'block',proxy:{server:'http://127.0.0.1:9',bypass:'127.0.0.1,localhost'},
    launchOptions:{proxy:{server:'http://127.0.0.1:9',bypass:'127.0.0.1,localhost'},args:['--disable-background-networking','--disable-component-update','--no-first-run']}},
  webServer:{command:'python -m http.server 8137 --bind 127.0.0.1',cwd:root,
    url:process.env.ALM_BASE_URL,reuseExistingServer:process.env.ALM_REUSE_SERVER==='1',stdout:'ignore',stderr:'ignore'}
});
