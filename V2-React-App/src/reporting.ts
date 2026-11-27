import { categoryIds, categories } from './domain/categories';
import { dateDaysAgo, getLocalTodayIso } from './domain/dates';
import { MAX_TOTAL_CENTS } from './domain/money';
import type { Category } from './domain/categories';
import type { Transaction } from './schemas/transaction.schema';

export const periods = ['all', '7', '30', '90'] as const;
export type Period = (typeof periods)[number];
export const periodNames: Record<Period, string> = {
  all: 'Todo el historial',
  '7': 'Últimos 7 días',
  '30': 'Últimos 30 días',
  '90': 'Últimos 90 días',
};

const dayMs = 86_400_000;

function ordinal(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(0);
  date.setUTCFullYear(y, m - 1, d);
  return date.getTime() / dayMs;
}

function fromOrdinal(day: number) {
  return new Date(day * dayMs).toISOString().slice(0, 10);
}

export function byPeriod(entries: readonly Transaction[], period: Period, now: Date) {
  if (period === 'all') return entries;
  const today = getLocalTodayIso(now);
  const start = dateDaysAgo(now, Number(period) - 1);
  return entries.filter(({ date }) => date >= start && date <= today);
}

export function groupFlow(entries: readonly Transaction[], period: Period, now: Date) {
  if (!entries.length) return [];
  const [start, end] =
    period === 'all'
      ? entries.reduce<[number, number]>(
          ([first, last], { date }) => {
            const day = ordinal(date);
            return [Math.min(first, day), Math.max(last, day)];
          },
          [Infinity, -Infinity],
        )
      : [ordinal(dateDaysAgo(now, Number(period) - 1)), ordinal(getLocalTodayIso(now))];

  const span = end - start + 1;
  const width = Math.ceil(span / 6);
  const groups = Array.from({ length: Math.ceil(span / width) }, (_, i) => ({
    from: fromOrdinal(start + i * width),
    to: fromOrdinal(Math.min(end, start + (i + 1) * width - 1)),
    income: 0,
    expense: 0,
  }));
  // Los subconjuntos heredan el límite absoluto verificado por el núcleo.
  for (const { type, amountCents, date } of entries)
    groups[Math.floor((ordinal(date) - start) / width)][type] += amountCents;
  return groups;
}

export function axisTicks(maximum: number): number[] {
  // La escala redondea al siguiente paso de la serie 1, 2, 5 sin sumar importes del historial.
  const third = Math.max(1, maximum / 3);
  const power = 10 ** Math.floor(Math.log10(third));
  const step = ([1, 2, 5, 10].find((n) => n * power >= third) ?? 10) * power;
  const top = BigInt(Math.min(MAX_TOTAL_CENTS, step * 3));
  return [0n, top / 3n, (top * 2n) / 3n, top].map(Number);
}

export function spendByCategory(entries: readonly Transaction[]) {
  const amounts = new Map<Category, number>();
  let total = 0;
  for (const { type, amountCents, category } of entries) {
    if (type !== 'expense') continue;
    amounts.set(category, (amounts.get(category) ?? 0) + amountCents);
    total += amountCents;
  }
  return categoryIds
    .filter((id) => amounts.has(id))
    .map((id) => {
      const cents = amounts.get(id) ?? 0;
      const fraction = Number((BigInt(cents) * 10_000n) / BigInt(total)) / 100;
      return { id, label: categories[id].label, cents, fraction };
    })
    .sort((left, right) => right.cents - left.cents);
}
