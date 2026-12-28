import { test as base, expect } from '../../hub/shared/tests/node_modules/@playwright/test/index.mjs';
export { expect };
export const test = base.extend({
  localOnly: [async ({context,baseURL}, use) => {
    await context.route('**/*', route => new URL(route.request().url()).origin === baseURL
      ? route.continue() : route.abort());
    await use();
  }, {auto:true}]
});
