const ROOT = '/api/v1/admin';
let csrfToken = '';
let onSessionExpired = () => {};

export class AdminApiError extends Error {
  constructor(message, status, code, fields = {}) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export function setSessionExpiredHandler(handler) { onSessionExpired = handler; }
export function clearAdminSession() { csrfToken = ''; }

async function decode(response) {
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) {
      clearAdminSession();
      onSessionExpired();
    }
    throw new AdminApiError(payload?.error?.message || `Request failed (${response.status}).`, response.status, payload?.error?.code, payload?.error?.fields);
  }
  return { data: payload?.data, meta: payload?.meta, etag: response.headers.get('ETag') };
}

/** Frozen v1 adapter: same-origin session cookies, in-memory masked CSRF. */
export async function adminRequest(path, { method = 'GET', body, etag, signal } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && method !== 'HEAD') headers['X-CSRFToken'] = csrfToken;
  if (etag) headers['If-Match'] = etag;
  let response;
  try {
    response = await fetch(`${ROOT}${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin', cache: 'no-store', signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new AdminApiError('The server is unavailable. Please try again.', 0, 'unavailable');
  }
  return decode(response);
}

export async function bootstrapSession() {
  const response = await adminRequest('/session');
  csrfToken = response.data?.csrfToken || '';
  return response.data;
}

export async function login(loginName, password) {
  const response = await adminRequest('/login', { method: 'POST', body: { login: loginName, password } });
  csrfToken = response.data?.csrfToken || '';
  return response.data;
}

export async function logout() {
  const response = await adminRequest('/logout', { method: 'POST' });
  clearAdminSession();
  return response.data;
}

/** XHR is used only for upload progress; all errors still require a server response. */
export function uploadMedia(file, alt, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `${ROOT}/media`);
    request.withCredentials = true;
    request.setRequestHeader('X-CSRFToken', csrfToken);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round(event.loaded * 100 / event.total));
    };
    request.onerror = () => reject(new AdminApiError('Upload failed. Please retry.', 0, 'unavailable'));
    request.onload = () => {
      const payload = (() => { try { return JSON.parse(request.responseText); } catch { return null; } })();
      if (request.status === 401) { clearAdminSession(); onSessionExpired(); }
      if (request.status !== 201) {
        reject(new AdminApiError(payload?.error?.message || 'Upload failed. Please retry.', request.status, payload?.error?.code, payload?.error?.fields));
      } else {
        resolve(payload?.data);
      }
    };
    const form = new FormData();
    form.append('file', file);
    form.append('alt', alt);
    request.send(form);
  });
}
