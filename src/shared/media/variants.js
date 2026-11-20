const originals = import.meta.glob('../../assets/*.{png,jpg,jpeg}', { eager: true, query: '?url', import: 'default' });
const variants = import.meta.glob('../../assets/variants/*.webp', { eager: true, query: '?url', import: 'default' });

const stem = (path) => path.split('/').pop().replace(/\.[^.]+$/, '');
const sourceName = new Map(Object.entries(originals).map(([path, url]) => [url, stem(path)]));
const variantUrl = new Map(Object.entries(variants).map(([path, url]) => [stem(path), url]));
const widths = [480, 960, 1600];

export function imageSrcSet(src) {
  const name = sourceName.get(src);
  if (!name) return undefined;
  const entries = widths.map((width) => {
    const url = variantUrl.get(`${name}-${width}`);
    return url && `${url} ${width}w`;
  }).filter(Boolean);
  return entries.length ? entries.join(', ') : undefined;
}

export function optimizedImageUrl(src, preferredWidth = 1600) {
  const name = sourceName.get(src);
  if (!name) return src;
  const preferred = widths.filter((width) => width <= preferredWidth).reverse();
  for (const width of [...preferred, ...widths]) {
    const url = variantUrl.get(`${name}-${width}`);
    if (url) return url;
  }
  return src;
}
