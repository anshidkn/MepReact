import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const dist = path.resolve('dist');
const files = await readdir(dist);
assert.ok(files.includes('index.html'), 'public shell exists');
assert.ok(!files.includes('admin.html'), 'admin shell stays out of public artifact');
const assets = await readdir(path.join(dist, 'assets'));
const scripts = assets.filter((name) => name.endsWith('.js'));
const javascript = (await Promise.all(scripts.map((name) => readFile(path.join(dist, 'assets', name), 'utf8')))).join('\n');
assert.ok(!javascript.includes('/api/v1/admin'), 'admin API client stays out of public bundle');
assert.ok(!javascript.includes('Sign in to MEP Manage'), 'admin UI stays out of public bundle');
console.log(`PASS: public artifact has one shell and ${scripts.length} scripts without admin source`);
