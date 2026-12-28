import { defineConfig } from '../../hub/shared/tests/node_modules/@playwright/test/index.mjs';
export default defineConfig({
  testDir: '.', testMatch: 'existing-*.spec.mjs',
  grep: /Pairwiseai\/pairwise-pro-v2_2_evalue/,
  timeout: 120000, workers: 1, retries: 0, reporter: [['list']],
  outputDir: './legacy-results',
  use: {baseURL:process.env.ALM_BASE_URL, serviceWorkers:'block',
    launchOptions:{args:['--disable-background-networking','--disable-component-update','--no-first-run']}},
  projects: [{name:'chromium',use:{browserName:'chromium',viewport:{width:1280,height:900}}}],
});
