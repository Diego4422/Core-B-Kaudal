import { useRef, useState } from 'react';
import { mutationMessage } from '../hooks/useHistory';
import { Dialog } from './Dialog';
import type { OpenDialog } from './Dialog';

export function ConfirmDialog({
  trigger,
  close,
  title,
  description,
  label,
  apply,
  writeBlocked,
  onReview,
}: OpenDialog & {
  title: string;
  description: string;
  label: string;
  apply: () => Promise<void>;
  writeBlocked: boolean;
  onReview?: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function commit() {
    if (locked.current || writeBlocked) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      await apply();
    } catch (failure) {
      setError(mutationMessage(failure));
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={title}
      description={description}
      trigger={trigger}
      close={close}
      initialFocus={cancel}
      busy={busy}
    >
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {busy && (
        <p className="metric-note" role="status">
          Operación pendiente en la API de demostración.
        </p>
      )}
      <div className="dialog-actions">
        {onReview && (
          <button type="button" className="button secondary" disabled={busy} onClick={onReview}>
            Revisar historial
          </button>
        )}
        <button
          type="button"
          ref={cancel}
          className="button secondary"
          disabled={busy}
          onClick={close}
        >
          Cancelar
        </button>
        <button
          type="button"
          className="button primary"
          disabled={busy || writeBlocked}
          onClick={() => void commit()}
        >
          {label}
        </button>
      </div>
    </Dialog>
  );
}
