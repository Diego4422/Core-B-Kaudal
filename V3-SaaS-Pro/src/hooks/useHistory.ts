import { useIsMutating, useMutation, useQuery } from '@tanstack/react-query';
import { ApiError } from '../api/client';
import { historyKey, historyQuery } from '../api/history-query';
import type { CachedHistory } from '../api/history-query';
import type { History, RawForm, ResetInput } from '../api/contracts';
import { sortTransactions, summarize } from '../domain/calculations';
import { getLocalTodayIso } from '../domain/dates';
import { createFormSchema } from '../schemas/transaction.schema';
import type { Runtime } from '../runtime';

const writesKey = ['kaudal-v3', 'writes'] as const;

export type Command =
  | { kind: 'create'; input: RawForm }
  | { kind: 'delete'; id: string }
  | { kind: 'reset'; input: ResetInput };

export function mutationMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'No se pudo completar esta operación de demostración.';
}

export class HistoryMutationError extends Error {
  constructor(
    readonly original: unknown,
    readonly rolledBack: boolean,
  ) {
    const message = mutationMessage(original);
    super(rolledBack ? `${message} Se revirtió la vista provisional.` : message);
    this.name = 'HistoryMutationError';
  }
}

let nextTemporary = 0;

function optimistic(before: CachedHistory, command: Command, clock: () => Date): CachedHistory {
  if (command.kind === 'delete') {
    const transactions = before.transactions.filter(({ id }) => id !== command.id);
    return transactions.length < before.transactions.length
      ? { ...before, transactions, provisional: true }
      : before;
  }
  if (command.kind === 'reset') return before;

  const now = clock();
  const input = createFormSchema(getLocalTodayIso(now)).safeParse(command.input);
  if (!input.success) return before;
  const optimisticEntry = {
    ...input.data,
    id: `pending:${++nextTemporary}`,
    createdAt: now.toISOString(),
  };
  const entries = [...before.transactions, optimisticEntry];
  try {
    summarize(entries);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return before;
  }
  return { ...before, transactions: sortTransactions(entries), provisional: true };
}

export function useHistory(runtime: Runtime) {
  const { api, client, clock, queue } = runtime;
  const query = useQuery(historyQuery(api));
  const pending = useIsMutating({ mutationKey: writesKey }) > 0;
  const { mutateAsync } = useMutation({
    mutationKey: writesKey,
    mutationFn: (command: Command) =>
      queue.enqueue(async () => {
        // La captura, el cambio provisional y su resolución pertenecen al mismo turno de la cola.
        await client.cancelQueries({ queryKey: historyKey });
        const before = client.getQueryData<CachedHistory>(historyKey);
        const preview =
          before && before.persistence !== 'conflict' ? optimistic(before, command, clock) : before;
        const applied = preview !== before;
        if (applied) client.setQueryData(historyKey, preview);

        let confirmed: History;
        try {
          if (command.kind === 'create') confirmed = (await api.create(command.input)).history;
          else if (command.kind === 'delete') confirmed = await api.remove(command.id);
          else confirmed = await api.reset(command.input);
        } catch (error) {
          if (before) {
            const conflict = error instanceof ApiError && error.code === 'conflict';
            const restored = conflict ? { ...before, persistence: 'conflict' as const } : before;
            client.setQueryData(historyKey, restored);
          }
          throw new HistoryMutationError(error, applied);
        }

        // La respuesta validada ya contiene la versión confirmada y el UUID definitivo.
        client.setQueryData(historyKey, confirmed);
        await client.invalidateQueries({ queryKey: historyKey, refetchType: 'none' });
        return confirmed;
      }),
  });

  return {
    query,
    pending,
    execute: mutateAsync,
    prepareReset: () => queue.enqueue(api.prepareReset),
    refresh: () => {
      if (!queue.busy()) void query.refetch();
    },
  };
}
