import { getLocalTodayIso } from '../domain/dates';
import { createExamples } from '../domain/examples';
import { createStorageSchema } from '../schemas/transaction.schema';
import type { ApiResponse, Transaction } from '../schemas/transaction.schema';

export const STORAGE_KEY = 'kaudal_v1_data';

export type StoreAccess = Pick<Storage, 'getItem' | 'setItem'>;
export type Persistence = 'saved' | 'temporary' | 'protected';

export interface LoadedHistory {
  transactions: readonly Transaction[];
  persistence: Persistence;
  seeded: boolean;
}

const memoryMessage = 'Almacenamiento local no disponible: los cambios se mantienen solo en memoria durante esta sesión.';

export class StorageManager {
  private blocked = false;
  private readonly access: () => StoreAccess;

  constructor(access: () => StoreAccess = () => window.localStorage) {
    this.access = access;
  }

  load(now: Date): LoadedHistory {
    let raw: string | null;
    try {
      raw = this.access().getItem(STORAGE_KEY);
    } catch {
      return { transactions: [], persistence: 'temporary', seeded: false };
    }

    if (raw === null) {
      const transactions = createExamples(now);
      const saved = this.save(transactions, now);
      return { transactions, persistence: saved.ok ? 'saved' : 'temporary', seeded: true };
    }

    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      payload = null;
    }
    const parsed = createStorageSchema(getLocalTodayIso(now)).safeParse(payload);
    this.blocked = !parsed.success;
    if (parsed.success) return { transactions: parsed.data.transactions, persistence: 'saved', seeded: false };
    return { transactions: [], persistence: 'protected', seeded: false };
  }

  save(transactions: readonly Transaction[], now: Date): ApiResponse<null> {
    if (this.blocked) {
      return { ok: false, error: { code: 'protected', message: 'Los datos originales siguen protegidos.' } };
    }
    return this.write(transactions, now);
  }

  replaceAfterConfirmation(transactions: readonly Transaction[], now: Date): ApiResponse<null> {
    const saved = this.write(transactions, now);
    if (saved.ok) this.blocked = false;
    return saved;
  }

  private write(transactions: readonly Transaction[], now: Date): ApiResponse<null> {
    const payload = createStorageSchema(getLocalTodayIso(now)).safeParse({ schemaVersion: 1, transactions });
    if (!payload.success) {
      return { ok: false, error: { code: 'invalid', message: 'No se puede guardar un historial inválido.' } };
    }
    try {
      this.access().setItem(STORAGE_KEY, JSON.stringify(payload.data));
      return { ok: true, data: null };
    } catch {
      return { ok: false, error: { code: 'temporary', message: memoryMessage } };
    }
  }
}
