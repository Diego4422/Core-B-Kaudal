import { describe, expect, it } from 'vitest';
import {
  formatUsd,
  MAX_MOVEMENT_CENTS,
  MAX_TOTAL_CENTS,
  parseUsdToCents,
} from '../src/domain/money';
import {
  dateDaysAgo,
  formatLocalDate,
  getLocalTodayIso,
  isCalendarDate,
} from '../src/domain/dates';
import { sortTransactions, summarize } from '../src/domain/calculations';
import { emptyFilters, filterTransactions, hasFilters } from '../src/domain/filters';
import { createExamples } from '../src/domain/examples';
import {
  createFormSchema,
  storageSchema,
  createTransactionSchema,
} from '../src/schemas/transaction.schema';
import { formInput, now, record, today } from './fixtures';

describe('Céntimos y representación USD', () => {
  it.each([
    ['0.01', 1],
    [' 1.2 ', 120],
    ['005.09', 509],
    ['5', 500],
    ['999999999.99', MAX_MOVEMENT_CENTS],
    ['999999999.98', MAX_MOVEMENT_CENTS - 1],
  ])('convierte %s sin aproximaciones', (input, expected) => {
    expect(parseUsdToCents(input)).toBe(expected);
  });

  it.each([
    '',
    '  ',
    '0',
    '0.00',
    '1000000000',
    '1e5',
    '-1',
    '+1',
    '1 2',
    '1,2',
    '1..4',
    '1.002',
    '2.',
    '.1',
    'NaN',
    'Infinity',
    '1\n2',
    '$4',
    '１２',
  ])('rechaza %j', (input) => {
    expect(parseUsdToCents(input)).toBeNull();
  });

  it('mantiene los últimos céntimos del límite de la colección', () => {
    expect(formatUsd(MAX_TOTAL_CENTS, true)).toBe('+$90,071,992,547,409.91');
    expect(formatUsd(MAX_TOTAL_CENTS - 1)).toBe('$90,071,992,547,409.90');
    expect(formatUsd(-MAX_TOTAL_CENTS)).toBe('-$90,071,992,547,409.91');
    expect(formatUsd(0, true)).toBe('$0.00');
    expect(() => formatUsd(MAX_TOTAL_CENTS + 1)).toThrow(RangeError);
    expect(() => formatUsd(Number.NaN)).toThrow(RangeError);
  });
});

describe('Fechas locales y validez de registros', () => {
  it('distingue bisiestos, fechas inexistentes y el año cero', () => {
    expect(['0001-01-01', '2000-02-29', '2024-02-29', '2026-04-30'].every(isCalendarDate)).toBe(
      true,
    );
    expect(
      [
        '0000-01-01',
        '1900-02-29',
        '2026-02-29',
        '2026-04-31',
        '2026-13-01',
        '2026-01-00',
        '2026-1-1',
        '2026-11-27\n',
      ].some(isCalendarDate),
    ).toBe(false);
    expect(formatLocalDate('2026-11-07')).toBe('7 nov 2026');
    expect(getLocalTodayIso(new Date(2026, 10, 27, 23, 59))).toBe(today);
    expect(dateDaysAgo(new Date(2024, 2, 1, 0, 30), 1)).toBe('2024-02-29');
  });

  it('valida el tipo cruzado, hoy, futuros, descripción y UUID', () => {
    const schema = createTransactionSchema(today);
    expect(schema.safeParse(record(1, { date: today, category: 'other' })).success).toBe(true);
    expect(schema.safeParse(record(1, { type: 'expense', category: 'other' })).success).toBe(true);
    expect(schema.safeParse(record(1, { date: '2026-11-28' })).success).toBe(false);
    expect(schema.safeParse(record(1, { category: 'marketing' })).success).toBe(false);
    expect(schema.safeParse(record(1, { amountCents: 0.1 })).success).toBe(false);
    expect(schema.safeParse(record(1, { id: 'invalid' })).success).toBe(false);
    expect(schema.safeParse(record(1, { createdAt: 'not-a-date' })).success).toBe(false);
    expect(schema.safeParse(record(1, { description: 'texto\n' })).success).toBe(false);
    expect(schema.safeParse(record(1, { description: 'x'.repeat(121) })).success).toBe(false);
  });

  it('convierte el DTO del formulario y asocia errores al campo correspondiente', () => {
    const schema = createFormSchema(today);
    expect(schema.parse(formInput({ description: '  Alta de cliente  ' }))).toEqual({
      type: 'income',
      amountCents: 12345,
      category: 'services',
      description: 'Alta de cliente',
      date: today,
    });
    for (const [input, path] of [
      [formInput({ category: 'taxes' }), 'category'],
      [formInput({ amount: '1e5' }), 'amount'],
      [formInput({ description: '  x  ' }), 'description'],
      [formInput({ date: '2026-04-31' }), 'date'],
    ] as const) {
      const result = schema.safeParse(input);
      expect(result.error?.issues[0].path).toEqual([path]);
    }
  });

  it('genera ocho ejemplos en fechas calendario válidas aunque inicialice a principios de año', () => {
    const seeded = createExamples(new Date(2027, 0, 1, 0, 5));
    expect(seeded).toHaveLength(8);
    expect(storageSchema.safeParse({ schemaVersion: 1, transactions: seeded }).success).toBe(true);
    expect(seeded[0].date).toBe('2027-01-01');
    expect(seeded[7].date).toBe('2026-12-20');
    expect(summarize(seeded)).toEqual({
      income: 745000,
      expense: 262950,
      net: 482050,
      incomeCount: 4,
      expenseCount: 4,
    });
  });
});

describe('Colección, filtros y saldos seguros', () => {
  it('ordena por fecha, instante de creación e identificador sin alterar la entrada', () => {
    const entries = Object.freeze([
      record(3),
      record(2, { createdAt: '2026-11-27T11:00:00.000-03:00' }),
      record(4, { date: '2026-11-25' }),
      record(1),
    ]);
    expect(sortTransactions(entries).map(({ id }) => id.slice(-1))).toEqual(['2', '1', '3', '4']);
    expect(entries[0].id.endsWith('3')).toBe(true);
  });

  it('suma ingresos y gastos con un neto que admite saldo negativo', () => {
    const entries = [
      record(),
      record(2, { type: 'expense', category: 'operations', amountCents: 40000 }),
    ];
    expect(summarize(entries)).toEqual({
      income: 12050,
      expense: 40000,
      net: -27950,
      incomeCount: 1,
      expenseCount: 1,
    });
    expect(summarize([]).net).toBe(0);
    expect(() => summarize([record(1, { amountCents: MAX_MOVEMENT_CENTS + 1 })])).toThrow(
      'límites',
    );
  });

  it('valida IDs únicos aunque cambie su capitalización', () => {
    const first = record();
    const duplicate = record(2, { id: first.id.toUpperCase() });
    expect(() => summarize([first, duplicate])).toThrow('duplicados');
    expect(
      storageSchema.safeParse({ schemaVersion: 1, transactions: [first, duplicate] }).success,
    ).toBe(false);
  });

  it('acepta el límite acumulado exacto y rechaza un céntimo más incluso con compensación', () => {
    const count = Math.floor(MAX_TOTAL_CENTS / MAX_MOVEMENT_CENTS);
    const remainder = MAX_TOTAL_CENTS - count * MAX_MOVEMENT_CENTS;
    const entries = Array.from({ length: count }, (_, index) =>
      record(index, { amountCents: MAX_MOVEMENT_CENTS }),
    );
    entries.push(record(count, { amountCents: remainder, type: 'expense', category: 'other' }));
    expect(summarize(entries).net).toBe(MAX_TOTAL_CENTS - 2 * remainder);
    const excessive = [
      ...entries,
      record(count + 1, { amountCents: 1, type: 'expense', category: 'other' }),
    ];
    expect(() => summarize(excessive)).toThrow('límite seguro');
    expect(storageSchema.safeParse({ schemaVersion: 1, transactions: excessive }).success).toBe(
      false,
    );
  });

  it('combina filtros y calcula su subtotal sin tocar el saldo de origen', () => {
    const entries = createExamples(now);
    const filters = { ...emptyFilters, query: '  CONSULTORIA  ', type: 'income' } as const;
    expect(hasFilters(filters)).toBe(true);
    expect(hasFilters({ ...emptyFilters, query: ' ' })).toBe(false);
    expect(summarize(filterTransactions(entries, filters)).net).toBe(180000);
    expect(filterTransactions(entries, { ...filters, category: 'software' })).toEqual([]);
    expect(filterTransactions(entries, { ...emptyFilters, query: 'operación' })).toHaveLength(1);
    expect(summarize(entries).net).toBe(482050);
  });
});
