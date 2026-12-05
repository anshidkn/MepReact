import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const manifestPath = process.env.IMAGE_MANIFEST || new URL('../../../mep-browser-audit/output/image-manifest.json', import.meta.url);
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const base = process.env.PUBLIC_TEST_URL || 'http://127.0.0.1:5173/MepReact/';
const output = fileURLToPath(new URL('../src/assets/variants/', import.meta.url));
await mkdir(output, { recursive: true });

const browser = await chromium.launch({ headless: true });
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
