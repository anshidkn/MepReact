// Documentation-only Vite build-interface spike. Uses installed Vite; installs nothing.
// Run from repo root: node docs/testing/verify-vite-interface.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const fromFrontend = createRequire(new URL('../../frontend/package.json', import.meta.url));
const { build } = await import(pathToFileURL(fromFrontend.resolve('vite')).href);

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mep-vite-interface-'));
try {
  fs.writeFileSync(path.join(tempRoot, 'admin.html'),
    '<!doctype html><html><head><meta charset="UTF-8"></head><body><div id="root"></div><script type="module" src="./admin-entry.js"></script></body></html>\n');
  fs.writeFileSync(path.join(tempRoot, 'admin-entry.js'),
    'document.querySelector("#root").textContent = "Admin shell";\n');
  await build({
    configFile: false,
    root: tempRoot,
    base: '/static/admin/',
    build: {
      outDir: path.join(tempRoot, 'dist-admin'),
      emptyOutDir: true,
      manifest: true,
      rollupOptions: { input: path.join(tempRoot, 'admin.html') }
    },
    logLevel: 'error'
  });
  const out = path.join(tempRoot, 'dist-admin');
  const html = fs.readFileSync(path.join(out, 'admin.html'), 'utf8');
  assert.match(html, /\/static\/admin\/assets\/admin-[^" ]+\.js/);
  assert(!fs.existsSync(path.join(out, 'index.html')), 'Single admin entry must not emit public index.html');
  const manifest = JSON.parse(fs.readFileSync(path.join(out, '.vite', 'manifest.json'), 'utf8'));
  assert.equal(manifest['admin.html'].isEntry, true);
  assert(manifest['admin.html'].file.startsWith('assets/'));
  console.log(JSON.stringify({ viteAdminEntry:'PASS', output:'dist-admin/admin.html', assetBase:'/static/admin/', manifest:'dist-admin/.vite/manifest.json' }));
} finally {
  const resolved = path.resolve(tempRoot);
  const allowed = path.resolve(os.tmpdir()) + path.sep;
  if (!resolved.startsWith(allowed) || !path.basename(resolved).startsWith('mep-vite-interface-')) throw new Error('Refusing cleanup outside temporary probe directory');
  fs.rmSync(resolved, { recursive: true, force: true });
}
