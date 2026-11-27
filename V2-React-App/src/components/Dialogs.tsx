import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode, RefObject } from 'react';
import { acceptsCategory, categories, categoryIds, typeLabels } from '../domain/categories';
import type { MovementType } from '../domain/categories';
import { getLocalTodayIso } from '../domain/dates';
import type { FieldErrors, FormFields } from '../schemas/transaction.schema';
import type { useTransactions } from '../hooks/useTransactions';
import { Icon } from './Icon';

interface DialogProps {
  title: string;
  description?: string;
  close: () => void;
  trigger: HTMLElement;
  initialFocus: RefObject<HTMLElement | null>;
  children: ReactNode;
}

function Dialog({ title, description, close, trigger, initialFocus, children }: DialogProps) {
  const modal = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const current = modal.current;
    if (!current) return;
    current.showModal();
    initialFocus.current?.focus();
    return () => {
      if (current.open) current.close();
      if (trigger.isConnected) trigger.focus();
      else document.getElementById('page-title')?.focus();
    };
  }, [initialFocus, trigger]);

  return (
    <dialog
      ref={modal}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="dialog-inner">
        <div className="panel-heading dialog-heading">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-button" aria-label="Cerrar diálogo" onClick={close}>
            <Icon name="close" />
          </button>
        </div>
        {description && (
          <p id={descriptionId} className="dialog-description">
            {description}
          </p>
        )}
        {children}
      </div>
    </dialog>
  );
}

interface OpenDialog {
  trigger: HTMLElement;
  close: () => void;
}
type RawDraft = Record<keyof FormFields, string>;

export function EntryDialog({
  trigger,
  close,
  add,
  onSuccess,
  now,
}: OpenDialog & {
  add: ReturnType<typeof useTransactions>['add'];
  onSuccess: (message: string) => void;
  now: () => Date;
}) {
  const amount = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<RawDraft>(() => ({
    type: 'income',
    amount: '',
    category: '',
    description: '',
    date: getLocalTodayIso(now()),
  }));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const type: MovementType = draft.type === 'expense' ? 'expense' : 'income';

  function change(key: keyof FormFields, value: string) {
    setDraft((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => ({ ...previous, [key]: undefined }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = add(draft);
    if (result.ok) {
      onSuccess(
        result.data === 'saved'
          ? 'Movimiento guardado.'
          : 'Movimiento registrado solo en memoria. No se guardó en este dispositivo.',
      );
      return;
    }
    const fields = 'fields' in result ? (result.fields ?? {}) : {};
    setErrors(fields);
    setMessage(result.error.message);
    const first = Object.keys(fields)[0];
    if (first) form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  }

  const inputs = [
    { name: 'amount', label: 'Monto (USD)', type: 'text', placeholder: '0.00' },
    {
      name: 'description',
      label: 'Descripción',
      type: 'text',
      placeholder: 'Ej. Venta de equipos',
    },
    { name: 'date', label: 'Fecha', type: 'date' },
  ] as const;

  function textField({ name, label, type: inputType, ...attributes }: (typeof inputs)[number]) {
    const error = errors[name];
    const id = `entry-${name}`;
    return (
      <div className="field" key={name}>
        <label htmlFor={id}>{label}</label>
        <div className={name === 'amount' ? 'money-field' : undefined}>
          {name === 'amount' && <span aria-hidden="true">$</span>}
          <input
            {...attributes}
            id={id}
            name={name}
            type={inputType}
            value={draft[name]}
            required
            ref={name === 'amount' ? amount : undefined}
            inputMode={name === 'amount' ? 'decimal' : undefined}
            max={name === 'date' ? getLocalTodayIso(now()) : undefined}
            maxLength={name === 'description' ? 120 : undefined}
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(event) => change(name, event.target.value)}
          />
        </div>
        {error && (
          <p className="field-error" id={`${id}-error`}>
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <Dialog
      title="Nuevo movimiento"
      description="Registra un ingreso o un gasto en dólares."
      trigger={trigger}
      close={close}
      initialFocus={amount}
    >
      <form ref={form} noValidate onSubmit={submit}>
        <fieldset className="type-field">
          <legend>Tipo de movimiento</legend>
          <div className="segments">
            {(['income', 'expense'] as const).map((value) => (
              <label key={value}>
                <input
                  type="radio"
                  name="type"
                  value={value}
                  checked={draft.type === value}
                  onChange={() => {
                    setDraft({
                      ...draft,
                      type: value,
                      category: draft.category === 'other' ? 'other' : '',
                    });
                    setErrors((previous) => ({
                      ...previous,
                      category: undefined,
                      type: undefined,
                    }));
                  }}
                />
                <span>
                  <Icon name={value} />
                  {typeLabels[value]}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {textField(inputs[0])}
        <div className="field">
          <label htmlFor="entry-category">Categoría</label>
          <select
            id="entry-category"
            name="category"
            value={draft.category}
            required
            aria-invalid={errors.category ? true : undefined}
            aria-describedby={errors.category ? 'entry-category-error' : undefined}
            onChange={(event) => change('category', event.target.value)}
          >
            <option value="">Selecciona una categoría</option>
            {categoryIds
              .filter((id) => acceptsCategory(id, type))
              .map((id) => (
                <option key={id} value={id}>
                  {categories[id].label}
                </option>
              ))}
          </select>
          {errors.category && (
            <p id="entry-category-error" className="field-error">
              {errors.category}
            </p>
          )}
        </div>
        {textField(inputs[1])}
        {textField(inputs[2])}
        {message && (
          <p className="field-error" role="alert">
            {message}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" className="button secondary" onClick={close}>
            Cancelar
          </button>
          <button type="submit" className="button primary">
            Guardar movimiento
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function ConfirmDialog({
  trigger,
  close,
  title,
  description,
  label,
  apply,
}: OpenDialog & {
  title: string;
  description: string;
  label: string;
  apply: () => string | undefined;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState('');
  return (
    <Dialog
      title={title}
      description={description}
      trigger={trigger}
      close={close}
      initialFocus={cancel}
    >
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <button type="button" ref={cancel} className="button secondary" onClick={close}>
          Cancelar
        </button>
        <button
          type="button"
          className="button primary"
          onClick={() => {
            const failure = apply();
            if (failure) setError(failure);
          }}
        >
          {label}
        </button>
      </div>
    </Dialog>
  );
}
