import { useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmationContext, ToastContext } from './feedbackContext';

export function AdminFeedbackProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const [toasts, setToasts] = useState([]);
  const cancelButton = useRef(null);
  const previousFocus = useRef(null);
  const dialogRef = useRef(null);

  const notify = useCallback((message) => {
    if (!message) return;
    const id = crypto.randomUUID();
    setToasts((current) => current.some((toast) => toast.message === message)
      ? current : [...current, { id, message }]);
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 5000);
  }, []);

  const confirm = useCallback((options) => {
    if (dialog) return;
    previousFocus.current = document.activeElement;
    setDialog(options);
    setDialogError('');
  }, [dialog]);

  const close = useCallback(() => {
    if (busy) return;
    dialog?.onCancel?.();
    setDialog(null);
    setDialogError('');
    requestAnimationFrame(() => previousFocus.current?.focus?.());
  }, [busy, dialog]);

  const accept = async () => {
    if (!dialog || busy) return;
    setBusy(true);
    setDialogError('');
    try {
      await dialog.action();
      setDialog(null);
      requestAnimationFrame(() => previousFocus.current?.focus?.());
    } catch (error) {
      setDialogError(error.message || 'The action could not be completed.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!dialog) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
      if (event.key !== 'Tab') return;
      const controls = [...dialogRef.current.querySelectorAll('button:not(:disabled)')];
      if (!controls.length) { event.preventDefault(); dialogRef.current.focus(); return; }
      if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); event.stopPropagation(); controls.at(-1).focus(); }
      else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); event.stopPropagation(); controls[0].focus(); }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [dialog, close]);
  useEffect(() => { if (dialog) (busy ? dialogRef : cancelButton).current?.focus(); }, [dialog, busy]);

  return <ConfirmationContext.Provider value={confirm}><ToastContext.Provider value={notify}>
    {children}
    {dialog && <div className="admin-dialog-backdrop"><div ref={dialogRef} className="admin-dialog" role="alertdialog" aria-modal="true" aria-labelledby="admin-dialog-title" aria-describedby="admin-dialog-description" tabIndex="-1">
      <p className="admin-eyebrow">Confirm action</p><h2 id="admin-dialog-title">{dialog.title}</h2>
      <p id="admin-dialog-description">{dialog.description}</p>
      {dialogError && <p className="admin-dialog-error" role="alert">{dialogError}</p>}
      <div className="admin-dialog-actions"><button ref={cancelButton} type="button" disabled={busy} onClick={close}>Cancel</button>
        <button type="button" className={dialog.destructive ? 'admin-danger' : 'admin-primary'} disabled={busy} onClick={accept}>{busy ? `${dialog.confirmLabel}…` : dialog.confirmLabel}</button></div>
    </div></div>}
    <div className="admin-toast-region" aria-label="Notifications" role="status" aria-live="polite">{toasts.map((toast) => <div className="admin-toast" key={toast.id}><span aria-hidden="true">✓</span><p>{toast.message}</p><button type="button" aria-label={`Dismiss notification: ${toast.message}`} onClick={() => setToasts((current) => current.filter((entry) => entry.id !== toast.id))}>×</button></div>)}</div>
  </ToastContext.Provider></ConfirmationContext.Provider>;
}
