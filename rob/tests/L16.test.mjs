import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
test('AI handoff does not offer a nonfunctional key workflow or assert device-only processing',()=>{const h=read('rob/index.html');assert.doesNotMatch(h,/id="btn-ai-run"|id="ai-key"|nothing leaves your device/);assert.match(h,/live model calls are not implemented/);});
