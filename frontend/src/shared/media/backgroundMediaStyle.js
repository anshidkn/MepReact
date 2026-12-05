import { optimizedImageUrl } from './variants';

export function backgroundMediaStyle(media) {
  const url = typeof media === 'string' ? media : media?.url;
  const point = typeof media === 'object' ? media?.focalPoint : null;
  if (!url) return {};
  return {
    backgroundImage: `url(${optimizedImageUrl(url)})`,
    ...(point && Number.isFinite(point.x) && Number.isFinite(point.y)
      ? { backgroundPosition: `${point.x * 100}% ${point.y * 100}%` }
      : {}),
  };
}
