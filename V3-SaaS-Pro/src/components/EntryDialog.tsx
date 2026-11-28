import { useEffect, useRef } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { acceptsCategory, categories, categoryIds, typeLabels } from '../domain/categories';
import { getLocalTodayIso } from '../domain/dates';
import { createFormSchema } from '../schemas/transaction.schema';
import type { FormFields } from '../schemas/transaction.schema';
import type { RawForm } from '../api/contracts';
import { mutationMessage } from '../hooks/useHistory';
import type { WriteResult } from '../hooks/useHistory';
import { Icon } from './Icon';
import { Dialog } from './Dialog';
import type { OpenDialog } from './Dialog';

export function EntryDialog({
  trigger,
  close,
  active,
  writeBlocked,
  onReview,
  add,
  onSuccess,
  now,
}: OpenDialog & {
  add: (input: RawForm) => Promise<WriteResult>;
  onSuccess: (history: WriteResult) => void;
  writeBlocked: boolean;
  onReview?: () => void;
  now: () => Date;
}) {
  const amount = useRef<HTMLInputElement>(null);
  const locked = useRef(false);
  const completed = useRef(false);
  const focusedSubmit = useRef(0);
  const { register, control, getValues, resetField, handleSubmit, setError, setFocus, formState } =
    useForm<FormFields, unknown, FormFields>({
      resolver: (values, context, options) =>
        zodResolver(createFormSchema(getLocalTodayIso(now())), undefined, { raw: true })(
          values,
          context,
          options,
        ),
      shouldFocusError: false,
      defaultValues: { type: 'income', amount: '', description: '', date: getLocalTodayIso(now()) },
    });
  const type = useWatch({ control, name: 'type' });
  const { errors, isSubmitting, submitCount } = formState;
  useEffect(() => {
    if (isSubmitting || focusedSubmit.current === submitCount) return;
    focusedSubmit.current = submitCount;
    const first = (['type', 'amount', 'category', 'description', 'date'] as const).find(
      (key) => errors[key],
    );
    if (first) setFocus(first);
  }, [errors, isSubmitting, setFocus, submitCount]);
  const submit = handleSubmit(async (values) => {
    try {
      const history = await add(values);
      completed.current = true;
      onSuccess(history);
    } catch (error) {
      setError('root.server', { message: mutationMessage(error) });
    }
  });

  const fields = [
    { name: 'amount', label: 'Monto (USD)', type: 'text', placeholder: '0.00' },
    {
      name: 'description',
      label: 'Descripción',
      type: 'text',
      placeholder: 'Ej. Venta de equipos',
    },
    { name: 'date', label: 'Fecha', type: 'date' },
  ] as const;

  function textField({ name, label, type: inputType, ...attributes }: (typeof fields)[number]) {
    const error = errors[name];
    const id = `entry-${name}`;
    const registration = register(name);
    return (
      <div className="field" key={name}>
        <label htmlFor={id}>{label}</label>
        <div className={name === 'amount' ? 'money-field' : undefined}>
          {name === 'amount' && <span aria-hidden="true">$</span>}
          <input
            {...attributes}
            {...registration}
            id={id}
            type={inputType}
            required
            ref={
              name === 'amount'
                ? (element) => {
                    registration.ref(element);
                    amount.current = element;
                  }
                : registration.ref
            }
            inputMode={name === 'amount' ? 'decimal' : undefined}
            max={name === 'date' ? getLocalTodayIso(now()) : undefined}
            maxLength={name === 'description' ? 120 : undefined}
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
          />
        </div>
        {error && (
          <p className="field-error" id={`${id}-error`}>
            {error.message}
          </p>
        )}
      </div>
    );
  }

  const invalid = Boolean(
    errors.amount || errors.description || errors.category || errors.date || errors.type,
  );
  return (
    <Dialog
      title="Nuevo movimiento"
      description="Registra un ingreso o un gasto en dólares."
      trigger={trigger}
      close={close}
      initialFocus={amount}
      busy={isSubmitting}
      active={active}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (locked.current || writeBlocked) return;
          locked.current = true;
          void submit(event).finally(() => {
            if (!completed.current) locked.current = false;
          });
        }}
      >
        <fieldset className="entry-fields" disabled={isSubmitting}>
          <fieldset className="type-field">
            <legend>Tipo de movimiento</legend>
            <div className="segments">
              {(['income', 'expense'] as const).map((value) => (
                <label key={value}>
                  <input
                    {...register('type', {
                      onChange: () => {
                        if (getValues('category') !== 'other') resetField('category');
                      },
                    })}
                    type="radio"
                    value={value}
                  />
                  <span>
                    <Icon name={value} />
                    {typeLabels[value]}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {textField(fields[0])}
          <div className="field">
            <label htmlFor="entry-category">Categoría</label>
            <select
              {...register('category')}
              id="entry-category"
              required
              aria-invalid={errors.category ? true : undefined}
              aria-describedby={errors.category ? 'entry-category-error' : undefined}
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
                {errors.category.message}
              </p>
            )}
          </div>
          {textField(fields[1])}
          {textField(fields[2])}
        </fieldset>
        {invalid && (
          <p className="field-error" role="alert">
            Revisa los campos señalados.
          </p>
        )}
        {errors.root?.server && (
          <p className="field-error" role="alert">
            {errors.root.server.message}
          </p>
        )}
        {isSubmitting && (
          <p className="metric-note" role="status">
            Guardando en la API de demostración. El cambio sigue pendiente.
          </p>
        )}
        <div className="dialog-actions">
          {onReview && (
            <button
              type="button"
              className="button secondary"
              disabled={isSubmitting}
              onClick={onReview}
            >
              Revisar historial
            </button>
          )}
          <button
            type="button"
            className="button secondary"
            disabled={isSubmitting}
            onClick={close}
          >
            Cancelar
          </button>
          <button type="submit" className="button primary" disabled={isSubmitting || writeBlocked}>
            Guardar movimiento
          </button>
        </div>
      </form>
    </Dialog>
  );
}
