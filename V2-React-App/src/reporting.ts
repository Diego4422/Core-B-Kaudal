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

function periodBounds(period: Exclude<Period, 'all'>, now: Date) {
  return { from: dateDaysAgo(now, Number(period) - 1), to: getLocalTodayIso(now) };
}

export function byPeriod(entries: readonly Transaction[], period: Period, now: Date) {
  if (period === 'all') return entries;
  const { from, to } = periodBounds(period, now);
  return entries.filter(({ date }) => date >= from && date <= to);
}

export function excludedFutureCount(entries: readonly Transaction[], period: Period, now: Date) {
  if (period === 'all') return 0;
  const today = getLocalTodayIso(now);
  return entries.filter(({ date }) => date > today).length;
}

export function groupFlow(entries: readonly Transaction[], period: Period, now: Date) {
  const selected = byPeriod(entries, period, now);
  if (!selected.length) return [];
  const bounds = period === 'all' ? null : periodBounds(period, now);
  const [start, end] = bounds
    ? [ordinal(bounds.from), ordinal(bounds.to)]
    : selected.reduce<[number, number]>(
        ([first, last], { date }) => {
          const day = ordinal(date);
          return [Math.min(first, day), Math.max(last, day)];
        },
        [Infinity, -Infinity],
      );

  const span = end - start + 1;
  const width = Math.ceil(span / 6);
  const groups = Array.from({ length: Math.ceil(span / width) }, (_, i) => {
    const from = start + i * width;
    const to = Math.min(end, from + width - 1);
    const days = to - from + 1;
    return {
      from: fromOrdinal(from),
      to: fromOrdinal(to),
      days,
      partial: days < width,
      income: 0,
      expense: 0,
    };
  });

  // Los subconjuntos heredan el límite absoluto verificado por el núcleo.
  for (const { type, amountCents, date } of selected) {
    const group = groups[Math.floor((ordinal(date) - start) / width)];
    if (group) group[type] += amountCents;
  }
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
  if (total === 0) return [];
  const denominator = BigInt(total);
  return categoryIds
    .filter((id) => amounts.has(id))
    .map((id) => {
      const cents = amounts.get(id) ?? 0;
      const scaled = BigInt(cents) * 10_000n;
      return {
        id,
        label: categories[id].label,
        cents,
        proportion: cents / total,
        percentage: Number((scaled + denominator / 2n) / denominator) / 100,
        belowHundredth: scaled < denominator,
      };
    })
    .sort((left, right) => right.cents - left.cents);
}
