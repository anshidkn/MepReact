import { build } from 'esbuild';

const result = await build({
  entryPoints: ['src/adminMain.jsx'], bundle: true, format: 'esm', write: false, outdir: 'admin-check',
  loader: { '.jsx': 'jsx', '.webp': 'file', '.css': 'css' },
  define: { __APP_ROUTE_BASE__: JSON.stringify('/manage') },
});
if (!result.outputFiles.some((file) => file.path.endsWith('.js'))) throw new Error('No admin bundle emitted');
console.log(`PASS: admin source bundles into ${result.outputFiles.length} files`);
