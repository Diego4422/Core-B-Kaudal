import { dateDaysAgo } from './dates';
import type { Transaction, TransactionDraft } from '../schemas/transaction.schema';

const examples: readonly (Omit<TransactionDraft, 'date'> & { daysAgo: number })[] = [
  { daysAgo: 0, type: 'income', amountCents: 245000, category: 'sales', description: 'Venta de equipos de oficina' },
  { daysAgo: 2, type: 'expense', amountCents: 18950, category: 'software', description: 'Licencias de software' },
  { daysAgo: 3, type: 'income', amountCents: 180000, category: 'services', description: 'Consultoría de estrategia digital' },
  { daysAgo: 4, type: 'expense', amountCents: 42000, category: 'marketing', description: 'Campaña de captación' },
  { daysAgo: 6, type: 'income', amountCents: 275000, category: 'sales', description: 'Venta de mobiliario' },
  { daysAgo: 8, type: 'expense', amountCents: 154000, category: 'payroll', description: 'Honorarios del equipo' },
  { daysAgo: 10, type: 'income', amountCents: 45000, category: 'investments', description: 'Rendimiento mensual' },
  { daysAgo: 12, type: 'expense', amountCents: 48000, category: 'operations', description: 'Alquiler del estudio' },
];

export function createExamples(now: Date): Transaction[] {
  return examples.map(({ daysAgo, ...entry }, index) => ({
    ...entry,
    id: `f58b2015-77ab-42c6-9a0a-${String(index + 1).padStart(12, '0')}`,
    date: dateDaysAgo(now, daysAgo),
    createdAt: now.toISOString(),
  }));
}
