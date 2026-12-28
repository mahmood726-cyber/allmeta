const {registerHooks}=require('node:module');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const target=pathToFileURL(path.resolve(__dirname,'../../hub/shared/tests/node_modules/@playwright/test/index.mjs')).href;
registerHooks({resolve(specifier,context,next){return next(specifier==='@playwright/test'?target:specifier,context);}});
