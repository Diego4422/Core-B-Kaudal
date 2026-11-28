import { createExamples } from '../domain/examples';
import { storageSchema } from '../schemas/transaction.schema';
import type { ApiResponse, Transaction } from '../schemas/transaction.schema';

export const STORAGE_KEY = 'kaudal_v3_data';

export type StoreAccess = Pick<Storage, 'getItem' | 'setItem'>;
export type HistoryVersion = string | null;
type Protection = 'protected' | 'unreadable';
export type Persistence = 'saved' | 'temporary' | 'conflict' | Protection;

export interface LoadedHistory {
  transactions: readonly Transaction[];
  persistence: Persistence;
  seeded: boolean;
}

export const conflictMessage =
  'El historial cambió en otra pestaña. Recarga Kaudal antes de continuar.';
const memoryFailure = {
  ok: false,
  error: { code: 'temporary', message: 'No se pudo acceder al almacenamiento local.' },
} as const;

export class StorageManager {
  private protection: Protection | null = null;
  private lastSeen: HistoryVersion | undefined;
  private conflicted = false;
  private readonly access: () => StoreAccess;

  constructor(access: () => StoreAccess = () => window.localStorage) {
    this.access = access;
  }

  load(now: Date): LoadedHistory {
    this.conflicted = false;
    this.protection = null;
    this.lastSeen = undefined;
    const current = this.read();
    if (!current.ok) {
      this.protection = 'unreadable';
      return { transactions: [], persistence: 'unreadable', seeded: false };
    }

    const raw = current.data;
    this.lastSeen = raw;
    if (raw === null) {
      const transactions = createExamples(now);
      const saved = this.save(transactions);
      if (!saved.ok && saved.error.code === 'conflict') {
        return { transactions: [], persistence: 'conflict', seeded: false };
      }
      return { transactions, persistence: saved.ok ? 'saved' : 'temporary', seeded: true };
    }

    let payload: unknown;
    try {
      payload = JSON.parse(raw);
    } catch {
      payload = null;
    }
    const parsed = storageSchema.safeParse(payload);
    if (parsed.success)
      return { transactions: parsed.data.transactions, persistence: 'saved', seeded: false };
    this.protection = 'protected';
    return { transactions: [], persistence: 'protected', seeded: false };
  }

  save(transactions: readonly Transaction[]): ApiResponse<null> {
    if (this.conflicted) return this.conflict();
    if (this.protection || this.lastSeen === undefined) {
      return {
        ok: false,
        error: {
          code: this.protection ?? 'unreadable',
          message: 'Los datos originales siguen protegidos.',
        },
      };
    }
    return this.write(transactions, this.lastSeen);
  }

  prepareReplacement(): ApiResponse<HistoryVersion> {
    const current = this.checkCurrent(this.lastSeen);
    if (current.ok) this.lastSeen = current.data;
    return current;
  }

  replaceAfterConfirmation(
    transactions: readonly Transaction[],
    confirmedVersion: HistoryVersion,
  ): ApiResponse<null> {
    if (this.lastSeen !== confirmedVersion) return this.conflict();
    const saved = this.write(transactions, confirmedVersion);
    if (saved.ok) this.protection = null;
    return saved;
  }

  private read(): ApiResponse<HistoryVersion> {
    try {
      const raw = this.access().getItem(STORAGE_KEY);
      if (typeof raw === 'string' || raw === null) return { ok: true, data: raw };
    } catch {
      return memoryFailure;
    }
    return memoryFailure;
  }

  private conflict(): ApiResponse<never> {
    this.conflicted = true;
    return { ok: false, error: { code: 'conflict', message: conflictMessage } };
  }

  private checkCurrent(expected: HistoryVersion | undefined): ApiResponse<HistoryVersion> {
    if (this.conflicted) return this.conflict();
    const current = this.read();
    if (current.ok && expected !== undefined && current.data !== expected) return this.conflict();
    return current;
  }

  private write(transactions: readonly Transaction[], expected: HistoryVersion): ApiResponse<null> {
    const payload = storageSchema.safeParse({ schemaVersion: 1, transactions });
    if (!payload.success) {
      return {
        ok: false,
        error: { code: 'invalid', message: 'No se puede guardar un historial inválido.' },
      };
    }
    const next = JSON.stringify(payload.data);
    const current = this.checkCurrent(expected);
    if (!current.ok) return current;

    try {
      this.access().setItem(STORAGE_KEY, next);
      this.lastSeen = next;
      return { ok: true, data: null };
    } catch {
      return memoryFailure;
    }
  }
}
