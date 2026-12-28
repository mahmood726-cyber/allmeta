import {defineConfig} from '../../hub/shared/tests/node_modules/@playwright/test/index.mjs';
export default defineConfig({
  testDir:'../../hub/shared/tests',testMatch:'*.spec.mjs',timeout:90000,workers:2,
  outputDir:'./browser-results',reporter:'list',
  use:{baseURL:process.env.ALM_BASE_URL,serviceWorkers:'block',viewport:{width:1280,height:900},
    launchOptions:{args:['--disable-background-networking','--disable-component-update'],proxy:{server:'http://127.0.0.1:9',bypass:'127.0.0.1,localhost'}}},
});
