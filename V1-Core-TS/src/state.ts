import { sortTransactions, summarize } from './domain/calculations';
import { createExamples } from './domain/examples';
import { getLocalTodayIso } from './domain/dates';
import { createFormSchema, createTransactionSchema } from './schemas/transaction.schema';
import type { ApiResponse, FieldErrors, Transaction } from './schemas/transaction.schema';
import type { Persistence, StorageManager } from './storage/StorageManager';

type ChangeResult = ApiResponse<Persistence>;
export type AddResult = ChangeResult & { fields?: FieldErrors };

export function createState(
  storage: StorageManager,
  clock: () => Date = () => new Date(),
  identify: () => string = () => crypto.randomUUID(),
) {
  const initial = storage.load(clock());
  let transactions: readonly Transaction[] = sortTransactions(initial.transactions);
  let totals = summarize(transactions);
  let persistence = initial.persistence;

  function commit(next: readonly Transaction[], now: Date, recovery = false): ChangeResult {
    let calculated: ReturnType<typeof summarize>;
    try {
      calculated = summarize(next);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return { ok: false, error: { code: 'limits', message: error.message } };
    }
    const saved = recovery ? storage.replaceAfterConfirmation(next, now) : storage.save(next, now);
    if (!saved.ok && saved.error.code === 'invalid') return saved;
    transactions = sortTransactions(next);
    totals = calculated;
    if (saved.ok) persistence = 'saved';
    else if (persistence !== 'protected') persistence = 'temporary';
    return { ok: true, data: persistence };
  }

  return {
    snapshot: () => ({ transactions, totals, persistence }),
    add(input: unknown): AddResult {
      const now = clock();
      const today = getLocalTodayIso(now);
      const form = createFormSchema(today).safeParse(input);
      if (!form.success) {
        const fields: FieldErrors = {};
        for (const key of ['type', 'amount', 'category', 'description', 'date'] as const) {
          const issue = form.error.issues.find(({ path }) => path[0] === key);
          if (issue) fields[key] = issue.message;
        }
        return { ok: false, error: { code: 'form', message: 'Revisa los campos señalados.' }, fields };
      }
      const entry = createTransactionSchema(today).safeParse({
        ...form.data,
        id: identify(),
        createdAt: now.toISOString(),
      });
      if (!entry.success) {
        return { ok: false, error: { code: 'identity', message: 'No se pudo identificar el movimiento.' } };
      }
      return commit([...transactions, entry.data], now);
    },
    remove(id: string): ChangeResult {
      const next = transactions.filter((entry) => entry.id !== id);
      if (next.length === transactions.length) {
        return { ok: false, error: { code: 'missing', message: 'El movimiento ya no existe.' } };
      }
      return commit(next, clock());
    },
    reset(kind: 'examples' | 'empty'): ChangeResult {
      const now = clock();
      return commit(kind === 'examples' ? createExamples(now) : [], now, true);
    },
  };
}

export type AppState = ReturnType<typeof createState>;
