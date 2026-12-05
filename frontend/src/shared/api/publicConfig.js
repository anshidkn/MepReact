const cmsRequested = import.meta.env.VITE_PUBLIC_CMS_RENDERING === 'true';

export const hostedPublicCms = import.meta.env.MODE === 'public-render' && cmsRequested;
export const publicCmsEnabled = hostedPublicCms || (import.meta.env.DEV && cmsRequested);
export const hostedCareerIntakeClosed = import.meta.env.MODE === 'public-render'
  && import.meta.env.VITE_CAREER_SUBMISSIONS_ENABLED !== 'true';

const configuredBase = import.meta.env.VITE_API_BASE_URL?.trim();
export const publicApiBase = (configuredBase || '/api/v1').replace(/\/$/, '');

export function hasHostedPublicApi() {
  try {
    const url = new URL(configuredBase);
    return url.protocol === 'https:' && /^\/api\/v1\/?$/.test(url.pathname)
      && !url.username && !url.password && !url.search && !url.hash;
  } catch {
    return false;
  }
}
