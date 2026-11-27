import { describe, expect, it } from 'vitest';
import { summarize } from '../src/domain/calculations';
import { MAX_TOTAL_CENTS } from '../src/domain/money';
import { axisTicks, byPeriod, groupFlow, spendByCategory } from '../src/reporting';
import { now, record } from './fixtures';

describe('Informes derivados de un único historial', () => {
  it('conserva movimientos válidos futuros en el acumulado y aplica ambos límites al periodo', () => {
    const entries = [
      record(1, { date: '2026-11-20' }),
      record(2, { date: '2026-11-21' }),
      record(3),
      record(4, { date: '2026-11-28' }),
    ];
    expect(byPeriod(entries, 'all', now)).toBe(entries);
    expect(byPeriod(entries, '7', now).map(({ id }) => id)).toEqual([record(2).id, record(3).id]);
  });

  it('agrupa todas las fechas del periodo, conserva céntimos y representa intervalos sin datos', () => {
    const entries = [
      record(1, { date: '2026-11-21' }),
      record(2, { type: 'expense', amountCents: 1, category: 'other' }),
    ];
    const groups = groupFlow(entries, '7', now);
    expect(groups[0].from).toBe('2026-11-21');
    expect(groups.at(-1)?.to).toBe('2026-11-27');
    expect(groups.some(({ income, expense }) => !income && !expense)).toBe(true);
    expect(groups.reduce((sum, group) => sum + group.income - group.expense, 0)).toBe(
      summarize(entries).net,
    );
    expect(groupFlow([], 'all', now)).toEqual([]);
  });

  it('escala importes extremos con límites seguros y porcentajes finitos', () => {
    const ticks = axisTicks(MAX_TOTAL_CENTS);
    expect(ticks).toHaveLength(4);
    expect(ticks.every(Number.isSafeInteger)).toBe(true);
    expect(ticks[3]).toBe(MAX_TOTAL_CENTS);
    const spending = spendByCategory([
      record(1, { type: 'expense', amountCents: 1, category: 'operations' }),
      record(2, { type: 'expense', amountCents: 99_999_999_999, category: 'software' }),
    ]);
    expect(spending.map(({ cents }) => cents)).toEqual([99_999_999_999, 1]);
    expect(spending.every(({ fraction }) => Number.isFinite(fraction))).toBe(true);
  });
});
