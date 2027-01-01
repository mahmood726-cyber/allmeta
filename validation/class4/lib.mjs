import { readFileSync, writeFileSync } from 'node:fs';
export const load = () => JSON.parse(readFileSync(process.argv[2], 'utf8'));
export const out = {};
export const put = (k, v) => { out[k] = (typeof v === 'number' && Number.isFinite(v)) ? v : (typeof v === 'string' || typeof v === 'boolean') ? v : null; };
export const save = () => writeFileSync(process.argv[3], JSON.stringify(out));
