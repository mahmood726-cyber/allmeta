import { defineConfig, devices } from '@playwright/test';
export default defineConfig({ testDir:'.', testMatch:'*.spec.mjs', timeout:180000, expect:{timeout:30000}, workers:2, retries:1, fullyParallel:false,
 use:{ baseURL:'https://mahmood726-cyber.github.io/allmeta/' },
 projects:[{name:'chrome',use:{...devices['Desktop Chrome'],channel:'chrome'}},{name:'firefox',use:{...devices['Desktop Firefox']}},{name:'webkit',use:{...devices['Desktop Safari']}}]});
