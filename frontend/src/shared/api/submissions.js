import { publicApiBase } from './publicConfig';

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

function contactRetryGuidance(response) {
  const value = response.headers.get('Retry-After')?.trim();
  if (!value) return '';
  const seconds = /^\d+$/.test(value) ? Number(value)
    : /^\w{3}, \d{2} \w{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(value)
      ? Math.ceil((Date.parse(value) - Date.now()) / 1000)
      : NaN;
  return Number.isSafeInteger(seconds) && seconds > 0
    ? ` Please wait ${seconds} ${seconds === 1 ? 'second' : 'seconds'} before trying again.`
    : '';
}

async function parseResult(response, verifyContactReceipt = false) {
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof payload?.error?.message === 'string' && payload.error.message.trim()
      ? payload.error.message : errorMessage(response.status);
    const guidance = verifyContactReceipt && response.status === 429 ? contactRetryGuidance(response) : '';
    throw new SubmissionError(message + guidance, response.status, payload?.error?.fields || {});
  }
  const receiptId = payload?.data?.receiptId;
  const confirmed = verifyContactReceipt
    ? typeof receiptId === 'string' && receiptId.trim() && payload.data.status === 'received'
    : Boolean(receiptId);
  if (response.status !== 201 || !confirmed) {
    throw new SubmissionError('The server did not confirm receipt. Please try again.', response.status);
  }
  return receiptId;
}

/** Submit the frozen v1 contact payload; success requires a durable 201 receipt. */
export async function submitContact(values, idempotencyKey) {
  let response;
  try {
    response = await fetch(`${publicApiBase}/public/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({ ...values, challengeToken: '' }),
      credentials: 'omit',
    });
  } catch {
    throw new SubmissionError('The server is unavailable. Please try again later.', 0);
  }
  return parseResult(response, true);
}

/** Multipart career upload with byte progress. Never assumes an upload succeeded. */
export function submitCareer(values, idempotencyKey, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `${publicApiBase}/public/careers`);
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
