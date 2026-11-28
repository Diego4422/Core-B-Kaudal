import { useSyncExternalStore } from 'react';
import { skipToken, useIsMutating, useMutation, useQuery } from '@tanstack/react-query';
import { ApiError } from '../api/client';
import { historyKey, historyQuery, verificationKey } from '../api/history-query';
import type { CachedHistory, Verification } from '../api/history-query';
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

export type WriteResult = History & { reconciled?: true };

const transportAvailable = () => true;
const subscribeToLocalTransport = () => () => {};
const requiresReview =
  'El historial de la sesión se verificó. Revisa los movimientos antes de volver a intentar la operación.';
const uncertainMessage =
  'El resultado sigue sin confirmar. Consulta el historial para recuperar una vista fiable.';

function confirmedMatch(
  command: Command,
  before: CachedHistory | undefined,
  after: History,
  clock: () => Date,
) {
  if (!before || after.persistence === 'conflict') return false;
  if (command.kind === 'delete') {
    return (
      before.transactions.some(({ id }) => id === command.id) &&
      !after.transactions.some(({ id }) => id === command.id)
    );
  }
  if (command.kind === 'reset') {
    return (
      command.input.kind === 'empty' &&
      before.transactions.length > 0 &&
      after.transactions.length === 0
    );
  }
  const form = createFormSchema(getLocalTodayIso(clock())).safeParse(command.input);
  if (!form.success) return false;
  const existing = new Set(before.transactions.map(({ id }) => id));
  const added = after.transactions.filter(({ id }) => !existing.has(id));
  if (added.length !== 1) return false;
  const { amountCents, category, date, description, type } = form.data;
  return added.some(
    (entry) =>
      entry.amountCents === amountCents &&
      entry.category === category &&
      entry.date === date &&
      entry.description === description &&
      entry.type === type,
  );
}

export function useHistory(runtime: Runtime) {
  const { api, client, clock, queue, connection } = runtime;
  const available = useSyncExternalStore(
    connection?.subscribe ?? subscribeToLocalTransport,
    connection?.available ?? transportAvailable,
  );
  const query = useQuery(historyQuery(api));
  const { data: verification } = useQuery<Verification>({
    queryKey: verificationKey,
    queryFn: skipToken,
    enabled: false,
    initialData: 'ready',
  });
  const pending = useIsMutating({ mutationKey: writesKey }) > 0;

  function ensureWritable() {
    if (client.getQueryData<Verification>(verificationKey) !== 'ready') {
      throw new Error('Revisa el historial antes de volver a realizar operaciones.');
    }
    if (connection && !connection.available()) {
      throw new Error('Recarga Kaudal para recuperar el transporte local.');
    }
    const failure = client.getQueryState(historyKey)?.error;
    if (failure instanceof ApiError && failure.kind === 'transport') {
      throw new Error('Vuelve a consultar el historial antes de escribir.');
    }
  }

  const invalidate = () => client.invalidateQueries({ queryKey: historyKey, refetchType: 'none' });
  const { mutateAsync } = useMutation({
    mutationKey: writesKey,
    mutationFn: (command: Command): Promise<WriteResult> =>
      queue.enqueue(async () => {
        ensureWritable();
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
          if (error instanceof ApiError && error.writeRejected) {
            if (before) {
              const restored =
                error.code === 'conflict' ? { ...before, persistence: 'conflict' } : before;
              client.setQueryData(historyKey, restored);
            }
            throw new HistoryMutationError(error, applied);
          }

          try {
            confirmed = await api.reconcile();
          } catch (reconciliationError) {
            if (before) client.setQueryData(historyKey, before);
            client.setQueryData(verificationKey, 'uncertain');
            await invalidate();
            throw new Error(uncertainMessage, { cause: reconciliationError });
          }
          client.setQueryData(historyKey, confirmed);
          await invalidate();
          if (confirmedMatch(command, before, confirmed, clock)) {
            return { ...confirmed, reconciled: true };
          }
          client.setQueryData(verificationKey, 'review');
          throw new Error(requiresReview, { cause: error });
        }

        client.setQueryData(historyKey, confirmed);
        await invalidate();
        return confirmed;
      }),
  });

  return {
    query,
    pending,
    verification,
    available,
    writeBlocked:
      !available ||
      verification !== 'ready' ||
      (query.error instanceof ApiError && query.error.kind === 'transport'),
    execute: mutateAsync,
    prepareReset: () =>
      queue.enqueue(() => {
        ensureWritable();
        return api.prepareReset();
      }),
    refresh: () => {
      if (queue.busy()) return;
      if (verification === 'ready') return void query.refetch();
      void queue.enqueue(async () => {
        try {
          await client.fetchQuery({
            ...historyQuery(api),
            staleTime: 0,
            queryFn: ({ signal }) => api.reconcile(signal),
          });
          client.setQueryData(verificationKey, 'review');
        } catch {
          client.setQueryData(verificationKey, 'uncertain');
          await invalidate();
        }
      });
    },
    acknowledge: () => {
      if (!queue.busy() && available && client.getQueryData(verificationKey) === 'review') {
        client.setQueryData(verificationKey, 'ready');
      }
    },
  };
}
