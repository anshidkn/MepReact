import { imageSrcSet } from './variants';

export default function ResponsiveImage({ src, alt, sizes = '100vw', loading = 'lazy', ...props }) {
  return <img src={src} srcSet={imageSrcSet(src)} sizes={sizes} alt={alt} loading={loading} decoding="async" {...props} />;
}
