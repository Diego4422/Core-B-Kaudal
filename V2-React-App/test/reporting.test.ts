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
    expect(spending.every(({ percentage }) => Number.isFinite(percentage))).toBe(true);
  });
});

describe('Asignación exacta a intervalos', () => {
  it('asigna céntimos exactos en ambos bordes de cada intervalo y excluye los días externos', () => {
    const entries = [
      record(1, { date: '2026-11-20', amountCents: 9000 }),
      record(2, { date: '2026-11-21', amountCents: 101 }),
      record(3, { date: '2026-11-21', amountCents: 2 }),
      record(4, { date: '2026-11-22', type: 'expense', category: 'other', amountCents: 33 }),
      record(5, { date: '2026-11-23', type: 'expense', category: 'other', amountCents: 44 }),
      record(6, { date: '2026-11-24', amountCents: 2501 }),
      record(7, { date: '2026-11-25', amountCents: 562 }),
      record(8, { date: '2026-11-26', type: 'expense', category: 'other', amountCents: 300 }),
      record(9, { date: '2026-11-27', amountCents: 432 }),
      record(10, { date: '2026-11-27', type: 'expense', category: 'other', amountCents: 7 }),
      record(11, { date: '2026-11-28', type: 'expense', category: 'other', amountCents: 12000 }),
    ];

    expect(groupFlow(entries, '7', now)).toEqual([
      { from: '2026-11-21', to: '2026-11-22', days: 2, partial: false, income: 103, expense: 33 },
      { from: '2026-11-23', to: '2026-11-24', days: 2, partial: false, income: 2501, expense: 44 },
      { from: '2026-11-25', to: '2026-11-26', days: 2, partial: false, income: 562, expense: 300 },
      { from: '2026-11-27', to: '2026-11-27', days: 1, partial: true, income: 432, expense: 7 },
    ]);
    expect(groupFlow([entries[0], entries[10]], '7', now)).toEqual([]);
  });

  it('mantiene los huecos y los bordes exactos al cruzar varios años', () => {
    const entries = [
      record(1, { date: '2023-12-31', amountCents: 111 }),
      record(2, { date: '2024-05-01', type: 'expense', category: 'other', amountCents: 222 }),
      record(3, { date: '2024-05-02', amountCents: 333 }),
      record(4, { date: '2025-01-02', type: 'expense', category: 'other', amountCents: 444 }),
      record(5, { date: '2025-01-03', amountCents: 555 }),
      record(6, { date: '2025-09-06', type: 'expense', category: 'other', amountCents: 666 }),
      record(7, { date: '2026-01-04', amountCents: 777 }),
    ];

    const groups = groupFlow(entries, 'all', now);
    expect(
      groups.map(({ from, to, days, partial, income, expense }) => [
        from,
        to,
        days,
        partial,
        income,
        expense,
      ]),
    ).toEqual([
      ['2023-12-31', '2024-05-01', 123, false, 111, 222],
      ['2024-05-02', '2024-09-01', 123, false, 333, 0],
      ['2024-09-02', '2025-01-02', 123, false, 0, 444],
      ['2025-01-03', '2025-05-05', 123, false, 555, 0],
      ['2025-05-06', '2025-09-05', 123, false, 0, 0],
      ['2025-09-06', '2026-01-04', 121, true, 777, 666],
    ]);
  });
});

describe('Porcentajes de gasto derivados del total exacto', () => {
  it('redondea sin ajustar los porcentajes para que sumen cien', () => {
    const amounts = [1, 1, 1];
    const spending = spendByCategory(
      amounts.map((amountCents, i) =>
        record(i + 1, {
          type: 'expense',
          category: (['operations', 'software', 'marketing'] as const)[i],
          amountCents,
        }),
      ),
    );

    expect(spending.map(({ percentage }) => percentage)).toEqual([33.33, 33.33, 33.33]);
    expect(spending.every(({ proportion }) => proportion === 1 / 3)).toBe(true);
    expect(spendByCategory([record()])).toEqual([]);
  });

  it('redondea un empate y distingue valores positivos menores que 0,01 %', () => {
    const small = record(1, { type: 'expense', category: 'operations', amountCents: 1 });
    const large = record(2, { type: 'expense', category: 'software', amountCents: 31 });
    expect(spendByCategory([small, large])[1]).toMatchObject({
      percentage: 3.13,
      belowHundredth: false,
    });

    const extreme = Array.from({ length: 12 }, (_, i) =>
      record(i + 2, {
        type: 'expense',
        category: 'software',
        amountCents: 99_999_999_999,
      }),
    );
    const spending = spendByCategory([small, ...extreme]);
    expect(spending[0]).toMatchObject({ percentage: 100, belowHundredth: false });
    expect(spending[1]).toMatchObject({
      cents: 1,
      percentage: 0,
      belowHundredth: true,
      proportion: 1 / (12 * 99_999_999_999 + 1),
    });
    expect(spendByCategory([small, { ...large, amountCents: 10_526 }])[1]).toMatchObject({
      percentage: 0.01,
      belowHundredth: true,
    });
  });
});
