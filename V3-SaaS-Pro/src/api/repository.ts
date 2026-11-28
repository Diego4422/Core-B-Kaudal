import { createState } from '../state';
import type { AppState, ResetPlan } from '../state';
import { StorageManager } from '../storage/StorageManager';
import type { ApiResponse } from '../schemas/transaction.schema';
import type { History, RawForm, ResetInput, ResetTicket } from './contracts';

function failure(code: string, message: string) {
  return { ok: false, error: { code, message } } as const;
}

export function createRepository(
  storage = new StorageManager(),
  clock: () => Date = () => new Date(),
  identify?: () => string,
) {
  let engine: AppState | undefined;
  let conflicted = false;
  let revision = 0;
  let nextTicket = 0;
  let confirmation: { id: string; revision: number; plan: ResetPlan } | undefined;

  function session() {
    engine ??= createState(storage, clock, identify);
    return engine;
  }

  function read(): History {
    const snapshot = session().snapshot();
    return {
      transactions: [...snapshot.transactions],
      persistence: conflicted ? 'conflict' : snapshot.persistence,
    };
  }

  function observe(result: ApiResponse<unknown>) {
    if (result.ok) revision++;
    else if (result.error.code === 'conflict') conflicted = true;
  }

  return {
    read,
    create(input: RawForm): ApiResponse<{ history: History; id: string }> {
      const state = session();
      const prior = new Set(state.snapshot().transactions.map(({ id }) => id));
      const result = state.add(input);
      observe(result);
      if (!result.ok) return failure(result.error.code, result.error.message);
      const history = read();
      const added = history.transactions.find(({ id }) => !prior.has(id));
      if (!added) throw new Error('El alta confirmada debe tener un identificador nuevo.');
      return { ok: true, data: { history, id: added.id } };
    },
    remove(id: string): ApiResponse<History> {
      const result = session().remove(id);
      observe(result);
      return result.ok ? { ok: true, data: read() } : result;
    },
    prepare(): ApiResponse<ResetTicket> {
      const result = session().prepareReset();
      if (!result.ok) {
        observe(result);
        return result;
      }
      // Una nueva solicitud sustituye el plan anterior. El contenido original no viaja por HTTP.
      const ticket = String(++nextTicket);
      confirmation = { id: ticket, revision, plan: result.data };
      return { ok: true, data: { mode: result.data.mode, ticket } };
    },
    reset(input: ResetInput): ApiResponse<History> {
      if (confirmation?.id !== input.ticket || confirmation.revision !== revision) {
        return failure('stale-confirmation', 'El historial cambió. Abre una nueva confirmación.');
      }

      const result = session().reset(input.kind, confirmation.plan);
      observe(result);
      if (!result.ok) return result;
      confirmation = undefined;
      return { ok: true, data: read() };
    },
  };
}

export type Repository = ReturnType<typeof createRepository>;
