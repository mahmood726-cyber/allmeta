import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
test('badge makes no equivalence or significance claim',()=>{const b=read('rob/index.html').match(/id="bench-badge">(.*?)<\/span>/s)[1];assert.doesNotMatch(b,/not distinguishable|not statistically significant/);assert.match(b,/no superiority claimed/);});
