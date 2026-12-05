import { createContext, useCallback, useContext, useLayoutEffect, useRef } from 'react';

export const DraftGuardContext = createContext(null);

export function useGuardedSelection() {
  return useContext(DraftGuardContext).guard;
}

export function useUnsavedChanges(dirty) {
  const { drafts } = useContext(DraftGuardContext);
  const token = useRef(Symbol('draft'));
  useLayoutEffect(() => {
    const key = token.current;
    if (dirty) drafts.add(key);
    return () => drafts.delete(key);
  }, [dirty, drafts]);
  return useCallback(() => drafts.delete(token.current), [drafts]);
}
