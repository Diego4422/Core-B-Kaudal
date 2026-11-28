import { useEffect, useId, useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { Icon } from './Icon';

export interface OpenDialog {
  trigger: HTMLElement;
  close: () => void;
  active?: boolean;
}
interface DialogProps extends OpenDialog {
  title: string;
  description: string;
  initialFocus: RefObject<HTMLElement | null>;
  busy: boolean;
  children: ReactNode;
}

export function Dialog({
  active = true,
  title,
  description,
  close,
  trigger,
  initialFocus,
  busy,
  children,
}: DialogProps) {
  const modal = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const current = modal.current;
    if (!current || !active) return;
    current.showModal();
    initialFocus.current?.focus();
    return () => {
      if (current.open) current.close();
      if (trigger.isConnected) trigger.focus();
      else document.getElementById('page-title')?.focus();
    };
  }, [active, initialFocus, trigger]);

  return (
    <dialog
      ref={modal}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="dialog-inner">
        <div className="panel-heading dialog-heading">
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            className="icon-button"
            disabled={busy}
            aria-label="Cerrar diálogo"
            onClick={close}
          >
            <Icon name="close" />
          </button>
        </div>
        <p id={descriptionId} className="dialog-description">
          {description}
        </p>
        {children}
      </div>
    </dialog>
  );
}
