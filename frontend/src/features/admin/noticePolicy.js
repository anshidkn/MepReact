import { Children } from 'react';

export function noticePresentation(state, children) {
  const parts = Children.toArray(children);
  const message = parts.length === 1 && typeof parts[0] === 'string' ? parts[0] : null;
  const displayState = state === 'success' && message?.endsWith('…') ? 'pending' : state;
  return { displayState, hasContent: parts.some((part) => typeof part !== 'string' || part.length > 0),
    toastMessage: displayState === 'success' && message ? message : null };
}

export function recordSaveCopy(isMedia) {
  return isMedia
    ? { pending: 'Saving media metadata…', success: 'Media metadata saved.', action: 'Save metadata' }
    : { pending: 'Saving draft…', success: 'Draft saved.', action: 'Save draft' };
}

export function recordArchiveMessage(result, name) {
  if (result?.data?.archived !== true) throw new Error('The server did not confirm that the record was archived. Reload before continuing.');
  return `${name} archived from the draft. Published content is unchanged.`;
}

export function mediaActionMessage(result, restore, name) {
  if (restore ? result?.data?.archived !== false : result?.data?.archived !== true || result?.data?.storageRetained !== true) {
    throw new Error('The server did not confirm the media change. Reload before continuing.');
  }
  return restore ? `${name} restored to the active library.` : `${name} archived. Stored image bytes were retained.`;
}
