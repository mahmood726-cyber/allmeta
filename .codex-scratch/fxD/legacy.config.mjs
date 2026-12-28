import config from './playwright.config.mjs';
import path from 'node:path';
export default {...config,testDir:path.resolve('HTA/tests/browser'),testMatch:'*.spec.js',
  reporter:[['list'],['json',{outputFile:path.resolve('.codex-scratch/fxD/legacy-results.json')}]],
  outputDir:path.resolve('.codex-scratch/fxD/legacy-results')};
