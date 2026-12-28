import path from 'node:path';
import {fileURLToPath} from 'node:url';
import original from '../../hub/shared/tests/playwright.config.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
export default {
  ...original,
  testDir:path.resolve(here,'../../hub/shared/tests'),
  testMatch:['hta-*.spec.mjs','layout-audit-2026-12-17.spec.mjs'],
  workers:2,
  retries:0,
  outputDir:path.join(here,'browser-results'),
  reporter:[['list'],['json',{outputFile:path.join(here,'browser-results.json')}]],
  use:{...original.use,serviceWorkers:'block'},
  projects:[{name:'chromium',use:{viewport:{width:1280,height:720},launchOptions:{args:['--disable-background-networking','--disable-component-update','--no-first-run']}}}],
  webServer:{...original.webServer,cwd:path.resolve(here,'../../hub/shared/tests')}
};
