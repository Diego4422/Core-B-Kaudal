import { MAX_MOVEMENT_CENTS, MAX_TOTAL_CENTS } from './money';
import type { Transaction } from '../schemas/transaction.schema';

export interface Totals {
  income: number;
  expense: number;
  net: number;
  incomeCount: number;
  expenseCount: number;
}

export function summarize(transactions: readonly Transaction[]): Totals {
  const totals: Totals = { income: 0, expense: 0, net: 0, incomeCount: 0, expenseCount: 0 };
  const ids = new Set<string>();
  let absolute = 0;
  for (const { id, amountCents, type } of transactions) {
    if (ids.has(id.toLowerCase())) throw new RangeError('Hay identificadores de movimiento duplicados.');
    ids.add(id.toLowerCase());
    if (!Number.isSafeInteger(amountCents) || amountCents < 1 || amountCents > MAX_MOVEMENT_CENTS) {
      throw new RangeError('Hay un importe fuera de los límites permitidos.');
    }
    if (amountCents > MAX_TOTAL_CENTS - absolute) {
      throw new RangeError('El importe acumulado supera el límite seguro de Kaudal.');
    }
    absolute += amountCents;
    totals[type] += amountCents;
    if (type === 'income') totals.incomeCount++;
    else totals.expenseCount++;
  }
  totals.net = totals.income - totals.expense;
  return totals;
}

export function sortTransactions(transactions: readonly Transaction[]): Transaction[] {
  return [...transactions].sort((left, right) =>
    right.date.localeCompare(left.date)
    || (Date.parse(right.createdAt) - Date.parse(left.createdAt))
    || left.id.localeCompare(right.id, 'en'));
}
