import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import { useConfirmAction } from './feedbackContext';
import { DraftGuardContext } from './unsavedChanges';

export default function DraftGuard({ children }) {
  const [drafts] = useState(() => new Set());
  const confirm = useConfirmAction();
  const shouldBlock = useCallback(() => drafts.size > 0, [drafts]);
  const blocker = useBlocker(shouldBlock);
  const promptedLocation = useRef(null);
  const guard = useCallback((leave, cancel) => {
    if (!drafts.size) { leave(); return; }
    confirm({ title: 'Discard unsaved changes?', description: 'Leaving this editor will discard your unsaved changes.',
      confirmLabel: 'Discard and leave', destructive: true, onCancel: cancel, action: leave });
  }, [confirm, drafts]);
  useEffect(() => {
    if (blocker.state !== 'blocked') { promptedLocation.current = null; return; }
    if (promptedLocation.current === blocker.location.key) return;
    promptedLocation.current = blocker.location.key;
    guard(blocker.proceed, blocker.reset);
  }, [blocker, guard]);
  useEffect(() => {
    const beforeUnload = (event) => { if (drafts.size) event.preventDefault(); };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [drafts]);
  const value = useMemo(() => ({ drafts, guard }), [drafts, guard]);
  return <DraftGuardContext.Provider value={value}>{children}</DraftGuardContext.Provider>;
}
