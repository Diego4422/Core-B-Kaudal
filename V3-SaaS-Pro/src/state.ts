import { sortTransactions, summarize } from './domain/calculations';
import { createExamples } from './domain/examples';
import { getLocalTodayIso } from './domain/dates';
import { createFormSchema, createTransactionSchema } from './schemas/transaction.schema';
import type { ApiResponse, FieldErrors, Transaction } from './schemas/transaction.schema';
import type { HistoryVersion, Persistence, StorageManager } from './storage/StorageManager';

export type ResetPlan = { mode: 'storage'; version: HistoryVersion } | { mode: 'memory' };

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
  let memoryOnly = false;

  function apply(next: readonly Transaction[], calculated: ReturnType<typeof summarize>) {
    transactions = sortTransactions(next);
    totals = calculated;
    return { ok: true, data: persistence } as const;
  }

  function commit(next: readonly Transaction[], confirmedVersion?: HistoryVersion): ChangeResult {
    let calculated: ReturnType<typeof summarize>;
    try {
      calculated = summarize(next);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return { ok: false, error: { code: 'limits', message: error.message } };
    }
    const replacing = confirmedVersion !== undefined;
    if (memoryOnly && !replacing) return apply(next, calculated);
    const saved = replacing
      ? storage.replaceAfterConfirmation(next, confirmedVersion)
      : storage.save(next);
    if (
      !saved.ok &&
      (replacing || saved.error.code === 'invalid' || saved.error.code === 'conflict')
    )
      return saved;

    if (saved.ok) {
      memoryOnly = false;
      persistence = 'saved';
    } else if (persistence !== 'protected' && persistence !== 'unreadable') {
      persistence = 'temporary';
    }
    return apply(next, calculated);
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
        return {
          ok: false,
          error: { code: 'form', message: 'Revisa los campos señalados.' },
          fields,
        };
      }
      let id: string;
      try {
        id = identify();
      } catch {
        return {
          ok: false,
          error: {
            code: 'identity',
            message:
              'No se pudo generar el identificador. Abre Kaudal en localhost o mediante HTTPS.',
          },
        };
      }
      const entry = createTransactionSchema(today).safeParse({
        ...form.data,
        id,
        createdAt: now.toISOString(),
      });
      if (!entry.success) {
        return {
          ok: false,
          error: { code: 'identity', message: 'No se pudo identificar el movimiento.' },
        };
      }
      return commit([...transactions, entry.data]);
    },
    remove(id: string): ChangeResult {
      const next = transactions.filter((entry) => entry.id !== id);
      if (next.length === transactions.length) {
        return { ok: false, error: { code: 'missing', message: 'El movimiento ya no existe.' } };
      }
      return commit(next);
    },
    prepareReset(): ApiResponse<ResetPlan> {
      const prepared = storage.prepareReplacement();
      if (prepared.ok) return { ok: true, data: { mode: 'storage', version: prepared.data } };
      return prepared.error.code === 'temporary'
        ? { ok: true, data: { mode: 'memory' } }
        : prepared;
    },
    reset(kind: 'examples' | 'empty', plan: ResetPlan): ChangeResult {
      const next = kind === 'examples' ? createExamples(clock()) : [];
      if (plan.mode === 'storage') return commit(next, plan.version);
      // Un reinicio temporal confirmado no autoriza una futura escritura automática.
      memoryOnly = true;
      if (persistence === 'saved') persistence = 'temporary';
      return apply(next, summarize(next));
    },
  };
}

export type AppState = ReturnType<typeof createState>;
