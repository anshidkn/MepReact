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
