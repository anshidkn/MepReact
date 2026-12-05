import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

for (const [name, base] of [['dist', '/assets/'], ['dist-pages', '/MepReact/assets/']]) {
  const dist = path.resolve(name);
  const files = await readdir(dist);
  assert.ok(files.includes('index.html'), `${name} public shell exists`);
  assert.ok(!files.includes('admin.html'), `${name} excludes admin shell`);
  const html = await readFile(path.join(dist, 'index.html'), 'utf8');
  assert.ok(html.includes(base), `${name} uses the expected asset base`);
  const assets = await readdir(path.join(dist, 'assets'));
  const scripts = assets.filter((asset) => asset.endsWith('.js'));
  const javascript = (await Promise.all(scripts.map((asset) => readFile(path.join(dist, 'assets', asset), 'utf8')))).join('\n');
  assert.ok(!javascript.includes('/api/v1/admin'), `${name} excludes the admin API client`);
  assert.ok(!javascript.includes('Sign in to MEP Manage'), `${name} excludes admin UI`);
}
const admin = path.resolve('dist-admin');
const adminFiles = await readdir(admin);
assert.ok(adminFiles.includes('admin.html'), 'admin shell exists');
assert.ok(!adminFiles.includes('index.html'), 'admin artifact excludes public shell');
const adminHtml = await readFile(path.join(admin, 'admin.html'), 'utf8');
assert.ok(adminHtml.includes('/static/admin/assets/'), 'admin uses the Django static asset base');
const manifest = JSON.parse(await readFile(path.join(admin, '.vite', 'manifest.json'), 'utf8'));
assert.deepEqual(Object.entries(manifest).filter(([, value]) => value.isEntry).map(([key]) => key), ['admin.html'], 'admin build has only its own entry');
assert.ok(manifest['admin.html'].isEntry, 'admin manifest identifies its entry');
console.log('PASS: render, Pages, and admin artifacts have isolated shells and assets');
