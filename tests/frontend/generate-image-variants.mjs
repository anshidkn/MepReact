import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const auditRequire = createRequire(path.resolve('../mep-browser-audit/package.json'));
const { chromium } = auditRequire('playwright');
const manifest = auditRequire('../mep-browser-audit/output/image-manifest.json');
const base = process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5173/MepReact/';
const output = path.resolve('src/assets/variants');
await mkdir(output, { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage();
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  for (const asset of manifest) {
    if (!/\.(png|jpe?g|svg)$/i.test(asset.name) || asset.bytes < 100_000) continue;
    const name = path.parse(asset.name).name;
    for (const width of asset.name.endsWith('.svg') ? [156] : [480, 960, 1600]) {
      if (width > asset.dimensions[0] * 1.15) continue;
      const source = new URL(`src/assets/${asset.name}`, base).href;
      const dataUrl = await page.evaluate(async ({ source, width }) => {
        const image = new Image();
        image.src = source;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(width, image.naturalWidth);
        canvas.height = Math.round(canvas.width * image.naturalHeight / image.naturalWidth);
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/webp', 0.82);
      }, { source, width });
      const bytes = Buffer.from(dataUrl.split(',')[1], 'base64');
      await writeFile(path.join(output, `${name}-${width}.webp`), bytes);
    }
    console.log(`Generated variants: ${asset.name}`);
  }
  await page.close();
} finally {
  await browser.close();
}
