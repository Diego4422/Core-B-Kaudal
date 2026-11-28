import { categories } from './categories';
import type { Category, MovementType } from './categories';
import type { Transaction } from '../schemas/transaction.schema';

export interface Filters {
  query: string;
  type: MovementType | '';
  category: Category | '';
}

export const emptyFilters: Readonly<Filters> = { query: '', type: '', category: '' };

function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es').trim();
}

export function hasFilters(filters: Filters): boolean {
  return Boolean(filters.query.trim() || filters.type || filters.category);
}

export function filterTransactions(transactions: readonly Transaction[], filters: Filters): Transaction[] {
  const query = normalize(filters.query);
  return transactions.filter((transaction) =>
    (!filters.type || transaction.type === filters.type)
    && (!filters.category || transaction.category === filters.category)
    && (!query || normalize(`${transaction.description} ${categories[transaction.category].label}`).includes(query)));
}
