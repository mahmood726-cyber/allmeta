import { defineConfig } from '../../hub/shared/tests/node_modules/@playwright/test/index.mjs';
export default defineConfig({
  testDir:'../../hub/shared/tests', testMatch:'h004-pairwise-estimators.spec.mjs',
  timeout:30000,workers:1,retries:0,reporter:[['list']],outputDir:'./browser-results',
  use:{baseURL:process.env.ALM_BASE_URL,serviceWorkers:'block',
    launchOptions:{args:['--disable-background-networking','--disable-component-update','--no-first-run']}},
});
