import { useState } from 'react';
import { imageSrcSet } from './variants';

export default function ResponsiveImage({ src, alt, sizes = '100vw', loading = 'lazy', ...props }) {
  const url = typeof src === 'string' ? src : src?.url;
  const [settled, setSettled] = useState(null);
  const state = settled?.url === url ? settled.state : 'loading';
  const focalPoint = typeof src === 'object' ? src?.focalPoint : null;
  const position = focalPoint && Number.isFinite(focalPoint.x) && Number.isFinite(focalPoint.y)
    ? { objectPosition: `${focalPoint.x * 100}% ${focalPoint.y * 100}%` }
    : {};
  return <img key={url} src={url} width={src?.width} height={src?.height} data-image-state={state}
    onLoad={() => setSettled({ url, state: 'ready' })} onError={() => setSettled({ url, state: 'error' })} srcSet={imageSrcSet(url)} sizes={sizes} alt={alt} loading={loading} decoding="async" {...props} style={{ ...props.style, ...position }} />;
}
