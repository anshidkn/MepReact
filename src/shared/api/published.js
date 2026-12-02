const apiBase = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, '');

export class PublishedApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.name = 'PublishedApiError';
    this.status = status;
    this.code = code;
  }
}

/** Only published v1 records are read. The browser sends no admin credentials. */
export async function publishedGet(path, releaseId, signal) {
  const url = new URL(`${apiBase}/public/${path.replace(/^\//, '')}`, window.location.origin);
  if (releaseId) url.searchParams.set('release', releaseId);
  let response;
  try { response = await fetch(url, { credentials: 'omit', cache: 'no-store', signal }); }
  catch (error) { if (signal?.aborted) throw error; throw new PublishedApiError('Published content is unavailable. Please retry.', 0, 'unavailable'); }
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new PublishedApiError(payload?.error?.message || 'Published content is unavailable. Please retry.', response.status, payload?.error?.code);
  if (payload?.meta?.apiVersion !== '1.0.0' || !payload.meta.releaseId || !payload.data) {
    throw new PublishedApiError('The content response is incomplete. Please retry.', response.status, 'invalid_response');
  }
  if (releaseId && payload.meta.releaseId !== releaseId) {
    throw new PublishedApiError('The content release changed during loading. Please retry.', 409, 'release_mismatch');
  }
  return payload;
}

async function publishedCollection(path, releaseId, signal) {
  const items = [];
  let total = 0;
  do {
    const response = await publishedGet(`${path}?limit=50&offset=${items.length}`, releaseId, signal);
    if (!Array.isArray(response.data) || !Number.isInteger(response.meta.total)) {
      throw new PublishedApiError('The published collection is incomplete.', 503, 'invalid_response');
    }
    total = response.meta.total;
    if (!response.data.length && items.length < total) {
      throw new PublishedApiError('The published collection could not be loaded.', 503, 'invalid_response');
    }
    items.push(...response.data);
  } while (items.length < total);
  return items;
}

function routeTarget(route) {
  const parts = route.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  if (parts.length === 2 && parts[0] === 'services') return { type: 'service', path: `services/${encodeURIComponent(parts[1])}` };
  if (parts.length === 2 && parts[0] === 'projects') return { type: 'project', path: `projects/${encodeURIComponent(parts[1])}` };
  if (parts.length > 1) throw new PublishedApiError('Page not found.', 404, 'not_found');
  const key = parts[0] || 'home';
  if (!['home', 'about', 'services', 'projects', 'careers', 'contact'].includes(key)) throw new PublishedApiError('Page not found.', 404, 'not_found');
  return { type: 'page', key, path: `pages/${key}` };
}

/** Pin every aggregate read to the first release; restart the entire render once on 410. */
export async function loadPublishedRoute(route, { pin, signal } = {}) {
  const target = routeTarget(route);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const primary = await publishedGet(target.path, pin, signal);
      const releaseId = primary.meta.releaseId;
      const required = [];
      if (target.key === 'home') required.push('hero-slides', 'partners', 'industries', 'testimonials');
      if (target.key === 'services' || target.type === 'service') required.push('services');
      if (target.key === 'projects') required.push('projects');
      const [site, ...collections] = await Promise.all([
        publishedGet('site', releaseId, signal),
        ...required.map((path) => publishedCollection(path, releaseId, signal)),
      ]);
      return {
        type: target.type, data: primary.data, releaseId,
        site: site.data,
        collections: Object.fromEntries(required.map((path, index) => [path, collections[index]])),
      };
    } catch (error) {
      if (!pin && error.status === 410 && attempt === 0) continue;
      throw error;
    }
  }
  throw new PublishedApiError('Published content is unavailable. Please retry.', 410, 'release_expired');
}
