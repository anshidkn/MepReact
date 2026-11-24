/** Admin dev proxies API requests, but Django serves local media from its own origin. */
export function adminMediaUrl(url) {
  if (!url || import.meta.env.MODE !== 'admin-dev') return url;
  const parsed = new URL(url, window.location.origin);
  if (parsed.origin !== window.location.origin || !parsed.pathname.startsWith('/media/')) return url;
  return new URL(parsed.pathname + parsed.search, import.meta.env.VITE_ADMIN_MEDIA_ORIGIN || 'http://127.0.0.1:8000').href;
}
