import { z } from 'zod';
import { acceptsCategory, categoryIds, movementTypes } from '../domain/categories';
import { isCalendarDate } from '../domain/dates';
import { MAX_MOVEMENT_CENTS, parseUsdToCents } from '../domain/money';
import { summarize } from '../domain/calculations';

const movementType = z.enum(movementTypes, { error: 'Selecciona ingreso o gasto.' });
const category = z.enum(categoryIds, { error: 'Selecciona una categoría.' });
const description = z.string()
  .refine((text) => !/[\r\n\u2028\u2029]/.test(text), 'Usa una sola línea en la descripción.')
  .trim()
  .min(3, 'Escribe al menos 3 caracteres.')
  .max(120, 'Usa hasta 120 caracteres.');

const calendarDate = z.string().refine(isCalendarDate, 'Ingresa una fecha válida.');

function createDateSchema(today: string) {
  return calendarDate.refine((date) => !isCalendarDate(date) || date <= today, 'La fecha no puede ser posterior a hoy.');
}

function compatible(data: { type: z.infer<typeof movementType>; category: z.infer<typeof category> }) {
  return acceptsCategory(data.category, data.type);
}

const categoryError = { message: 'La categoría no corresponde al tipo de movimiento.', path: ['category'] };

const storedTransactionSchema = z.strictObject({
  id: z.uuid(),
  type: movementType,
  amountCents: z.number().int().min(1).max(MAX_MOVEMENT_CENTS),
  category,
  description,
  date: calendarDate,
  createdAt: z.iso.datetime({ offset: true }),
}).refine(compatible, categoryError);

export function createTransactionSchema(today: string) {
  return storedTransactionSchema.refine(({ date }) => date <= today, {
    message: 'La fecha no puede ser posterior a hoy.',
    path: ['date'],
  });
}

export function createFormSchema(today: string) {
  return z.object({
    type: movementType,
    amount: z.string().transform((value, context) => {
      const cents = parseUsdToCents(value);
      if (cents !== null) return cents;
      context.addIssue({ code: 'custom', message: 'Ingresa de $0.01 a $999,999,999.99. Usa punto y hasta 2 decimales.' });
      return z.NEVER;
    }),
    category,
    description,
    date: createDateSchema(today),
  }).refine(compatible, categoryError)
    .transform(({ amount, ...fields }): TransactionDraft => ({ ...fields, amountCents: amount }));
}

export const storageSchema = z.strictObject({
  schemaVersion: z.literal(1),
  transactions: z.array(storedTransactionSchema).superRefine((entries, context) => {
    try {
      summarize(entries);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      context.addIssue({ code: 'custom', message: error.message });
    }
  }),
});

export type Transaction = z.infer<typeof storedTransactionSchema>;
export type TransactionDraft = Omit<Transaction, 'id' | 'createdAt'>;
export type FormFields = z.input<ReturnType<typeof createFormSchema>>;
export type FieldErrors = Partial<Record<keyof FormFields, string>>;
export type ApiResponse<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };
