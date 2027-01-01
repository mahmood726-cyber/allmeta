import {defineConfig} from '@playwright/test';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../../',import.meta.url));
const port=Number(process.env.ALM_PORT||8127);
const baseURL=process.env.ALM_BASE_URL||`http://127.0.0.1:${port}`;
if(Number(new URL(baseURL).port)!==port)throw Error('ALM_BASE_URL and ALM_PORT must name the same dedicated port');
export default defineConfig({
 testDir:'.',testMatch:'assumption-sliders.spec.mjs',timeout:120000,workers:1,
 outputDir:root+'.codex-scratch/fxX/browser-results',
 reporter:[['list'],['json',{outputFile:root+'.codex-scratch/fxX/browser-raw.json'}]],
 use:{baseURL,browserName:'chromium',trace:'retain-on-failure',serviceWorkers:'block'},
 projects:[{name:'wide',use:{viewport:{width:1280,height:900}}},{name:'mobile',use:{viewport:{width:390,height:844}}}],
 webServer:{command:`python -m http.server ${port} --bind 127.0.0.1 --directory .`,cwd:root,url:baseURL,reuseExistingServer:false,stdout:'ignore',stderr:'ignore'}
});
