import { fileURLToPath } from 'node:url';
import base from '../../hub/shared/tests/playwright.config.mjs';

export default {
  ...base,
  testDir: '../..',
  testMatch: [
    '**/grade-sof/tests/ois.spec.mjs',
    '**/hub/shared/tests/grade-sof-behavior.spec.mjs',
    '**/hub/shared/tests/grade-consistency.spec.mjs'
  ],
  webServer: { ...base.webServer, cwd: fileURLToPath(new URL('../../hub/shared/tests/', import.meta.url)) }
};
