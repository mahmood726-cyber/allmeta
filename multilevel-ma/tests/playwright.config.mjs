import base from '../../hub/shared/tests/playwright.config.mjs';
import { fileURLToPath } from 'node:url';
export default {
  ...base,
  testDir: '.',
  testMatch: 'vcalc.spec.mjs',
  webServer: { ...base.webServer, cwd: fileURLToPath(new URL('../../hub/shared/tests/', import.meta.url)) },
};
