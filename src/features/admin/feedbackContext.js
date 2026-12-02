import { createContext, useContext } from 'react';

export const ConfirmationContext = createContext(null);
export const ToastContext = createContext(null);

export function useConfirmAction() {
  const confirm = useContext(ConfirmationContext);
  if (!confirm) throw new Error('Confirmation dialog is unavailable.');
  return confirm;
}

export function useAdminToast() {
  return useContext(ToastContext);
}
