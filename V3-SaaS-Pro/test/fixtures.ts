import type { FormFields, Transaction } from '../src/schemas/transaction.schema';
import type { StoreAccess } from '../src/storage/StorageManager';
import { STORAGE_KEY } from '../src/storage/StorageManager';

export const now = new Date(2026, 10, 27, 12, 40);
export const today = '2026-11-27';

export function record(index = 1, overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: `471caf17-84ad-4567-80c6-${String(index).padStart(12, '0')}`,
    type: 'income',
    amountCents: 12050,
    category: 'services',
    description: 'Asesoría web',
    date: today,
    createdAt: '2026-11-27T13:00:00.000Z',
    ...overrides,
  };
}

export function formInput(overrides: Partial<FormFields> = {}) {
  return {
    type: 'income',
    amount: '123.45',
    category: 'services',
    description: 'Trabajo editorial',
    date: today,
    ...overrides,
  };
}

export function historyJson(transactions: readonly Transaction[]): string {
  return JSON.stringify({ schemaVersion: 1, transactions });
}

export function memoryStore(initial: string | null) {
  let raw = initial;
  let writes = 0;
  let fail = false;
  const access: StoreAccess = {
    getItem(key) {
      if (key !== STORAGE_KEY) throw new Error('unexpected key');
      return raw;
    },
    setItem(key, value) {
      if (key !== STORAGE_KEY) throw new Error('unexpected key');
      if (fail) throw new DOMException('Quota exceeded', 'QuotaExceededError');
      raw = value;
      writes++;
    },
  };
  return {
    access: () => access,
    raw: () => raw,
    writes: () => writes,
    setFailure: (next: boolean) => {
      fail = next;
    },
  };
}
