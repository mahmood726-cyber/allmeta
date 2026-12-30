import base from './bucher.config.mjs';
export default { ...base, testMatch: ['b10-narrow-sweep.spec.mjs'], grep: undefined,
  webServer: { ...base.webServer, url: base.webServer.url.replace('/bucher/', '/cinema/') } };
