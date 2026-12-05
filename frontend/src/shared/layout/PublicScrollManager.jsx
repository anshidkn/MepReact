import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

function anchorTarget(hash) {
  if (!hash) return null;
  const fragment = hash.slice(1);
  try {
    return document.getElementById(decodeURIComponent(fragment));
  } catch {
    return document.getElementById(fragment);
  }
}

export default function PublicScrollManager({ pending }) {
  const { key, pathname, search, hash } = useLocation();
  const navigationType = useNavigationType();
  const entryId = JSON.stringify([key, pathname, search, hash]);
  const positions = useRef(new Map());
  const current = useRef(null);

  useLayoutEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    const remember = () => {
      const entry = current.current;
      if (entry && !entry.waiting) positions.current.set(entry.id, window.scrollY);
    };
    window.addEventListener('scroll', remember, { passive: true });
    // Capture the outgoing position before a link or button can change the document height.
    document.addEventListener('click', remember, true);
    return () => {
      window.removeEventListener('scroll', remember);
      document.removeEventListener('click', remember, true);
      window.history.scrollRestoration = previous;
    };
  }, []);

  useLayoutEffect(() => {
    if (current.current?.id !== entryId) {
      const previous = current.current;
      const pageChanged = previous && previous.pathname !== pathname;
      const saved = navigationType === 'POP' ? positions.current.get(entryId) : undefined;
      const hashChanged = hash && (!previous || pageChanged || previous.hash !== hash);
      current.current = { id: entryId, pathname, hash, saved, anchor: hashChanged, waiting: true };
      if (pageChanged) window.scrollTo({ top: 0, behavior: 'instant' });
    }

    const entry = current.current;
    if (pending || !entry.waiting) return;
    if (entry.saved !== undefined) {
      window.scrollTo({ top: entry.saved, behavior: 'instant' });
    } else if (entry.anchor) {
      const target = anchorTarget(hash);
      if (target) {
        const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
        window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - margin, behavior: 'instant' });
      }
    }
    entry.waiting = false;
    positions.current.set(entryId, window.scrollY);
  }, [entryId, pathname, hash, navigationType, pending]);

  return null;
}
