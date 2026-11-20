const apiBase = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, '');

export class SubmissionError extends Error {
  constructor(message, status, fields = {}) {
    super(message);
    this.name = 'SubmissionError';
    this.status = status;
    this.fields = fields;
  }
}

const errorMessage = (status) => {
  if (status === 413) return 'The file is too large. Please choose a smaller file.';
  if (status === 415) return 'This file type is not accepted. Please choose another file.';
  if (status === 429) return 'Too many attempts. Please wait before trying again.';
  if (status === 503) return 'Submissions are temporarily unavailable. Please try again later.';
  return 'Your submission could not be sent. Please review the form and try again.';
};

async function parseResult(response) {
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new SubmissionError(payload?.error?.message || errorMessage(response.status), response.status, payload?.error?.fields || {});
  }
  if (response.status !== 201 || !payload?.data?.receiptId) {
    throw new SubmissionError('The server did not confirm receipt. Please try again.', response.status);
  }
  return payload.data.receiptId;
}

/** Submit the frozen v1 contact payload; success requires a durable 201 receipt. */
export async function submitContact(values, idempotencyKey) {
  let response;
  try {
    response = await fetch(`${apiBase}/public/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({ ...values, challengeToken: '' }),
      credentials: 'omit',
    });
  } catch {
    throw new SubmissionError('The server is unavailable. Please try again later.', 0);
  }
  return parseResult(response);
}

/** Multipart career upload with byte progress. Never assumes an upload succeeded. */
export function submitCareer(values, idempotencyKey, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `${apiBase}/public/careers`);
    request.setRequestHeader('Idempotency-Key', idempotencyKey);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onerror = () => reject(new SubmissionError('The server is unavailable. Please try again later.', 0));
    request.onload = () => {
      parseResult({ ok: request.status >= 200 && request.status < 300, status: request.status,
        json: async () => JSON.parse(request.responseText) }).then(resolve, reject);
    };
    const form = new FormData();
    Object.entries({ ...values, challengeToken: '' }).forEach(([key, value]) => form.append(key, value ?? ''));
    request.send(form);
  });
}
