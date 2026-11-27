import { describe, expect, it } from 'vitest';
import { StorageManager } from '../src/storage/StorageManager';
import { createState } from '../src/state';
import { formInput, historyJson, memoryStore, now, record, today } from './fixtures';

describe('StorageManager', () => {
  it('inicializa una vez y respeta el historial vacío explícito', () => {
    const store = memoryStore(null);
    const manager = new StorageManager(store.access);
    const result = manager.load(now);
    expect(result).toMatchObject({ seeded: true, persistence: 'saved' });
    expect(result.transactions).toHaveLength(8);
    expect(manager.load(now).seeded).toBe(false);
    expect(store.writes()).toBe(1);
    expect(manager.save([])).toEqual({ ok: true, data: null });
    expect(manager.load(now)).toEqual({ seeded: false, persistence: 'saved', transactions: [] });
    expect(store.writes()).toBe(2);
  });

  it.each([
    '{corrupto',
    '{"schemaVersion":2,"transactions":[]}',
    historyJson([record(), record()]),
    historyJson([record(3, { date: '2026-02-29' })]),
    '{"schemaVersion":1,"transactions":[{}]}',
  ])('protege el original %j y solo permite una sustitución explícita', (original) => {
    const store = memoryStore(original);
    const manager = new StorageManager(store.access);
    expect(manager.load(now)).toEqual({
      seeded: false,
      persistence: 'protected',
      transactions: [],
    });
    expect(manager.save([record()])).toMatchObject({ ok: false, error: { code: 'protected' } });
    expect(store.writes()).toBe(0);
    expect(store.raw()).toBe(original);
    const confirmed = manager.prepareReplacement();
    if (!confirmed.ok) throw new Error(confirmed.error.message);
    store.setFailure(true);
    expect(manager.replaceAfterConfirmation([], confirmed.data)).toMatchObject({
      ok: false,
      error: { code: 'temporary' },
    });
    expect(store.raw()).toBe(original);
    store.setFailure(false);
    expect(manager.replaceAfterConfirmation([], confirmed.data).ok).toBe(true);
    expect(manager.save([record(3)]).ok).toBe(true);
    expect(store.raw()).toBe(historyJson([record(3)]));
  });

  it('maneja el acceso bloqueado y la cuota agotada al sembrar', () => {
    const unavailable = new StorageManager(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    expect(unavailable.load(now)).toEqual({
      seeded: false,
      persistence: 'unreadable',
      transactions: [],
    });
    expect(unavailable.save([]).ok).toBe(false);
    const store = memoryStore(null);
    store.setFailure(true);
    const manager = new StorageManager(store.access);
    expect(manager.load(now)).toMatchObject({ seeded: true, persistence: 'temporary' });
    expect(store.raw()).toBeNull();
    expect(manager.save([record(), record()])).toMatchObject({
      ok: false,
      error: { code: 'invalid' },
    });
  });
});

describe('Pipeline de dominio, estado y persistencia', () => {
  it('registra, filtra del almacenamiento y elimina con cálculo exacto', () => {
    const store = memoryStore(historyJson([]));
    const manager = new StorageManager(store.access);
    const id = record(50).id;
    const state = createState(
      manager,
      () => now,
      () => id,
    );
    expect(state.add(formInput())).toEqual({ ok: true, data: 'saved' });
    expect(state.snapshot().totals.net).toBe(12345);
    expect(manager.load(now).transactions[0]).toMatchObject({
      id,
      date: today,
      amountCents: 12345,
    });
    expect(state.remove(id)).toEqual({ ok: true, data: 'saved' });
    expect(state.remove(id)).toMatchObject({ ok: false, error: { code: 'missing' } });
    expect(store.raw()).toBe(historyJson([]));
  });

  it('devuelve errores por campo y rechaza IDs incorrectos o repetidos sin escribir', () => {
    const store = memoryStore(historyJson([record()]));
    const state = createState(
      new StorageManager(store.access),
      () => now,
      () => record().id,
    );
    expect(state.add(formInput({ amount: '', date: '2026-11-30' }))).toMatchObject({
      ok: false,
      fields: { amount: expect.any(String), date: expect.any(String) },
    });
    const invalid = createState(
      new StorageManager(store.access),
      () => now,
      () => 'broken',
    );
    expect(invalid.add(formInput())).toMatchObject({ ok: false, error: { code: 'identity' } });
    expect(state.add(formInput())).toMatchObject({ ok: false, error: { code: 'limits' } });
    expect(store.writes()).toBe(0);
    expect(state.snapshot().transactions).toHaveLength(1);
  });

  it('mantiene cambios temporales y recupera al volver a poder escribir', () => {
    const store = memoryStore(historyJson([]));
    const state = createState(
      new StorageManager(store.access),
      () => now,
      () => record(70).id,
    );
    store.setFailure(true);
    expect(state.add(formInput())).toEqual({ ok: true, data: 'temporary' });
    expect(state.snapshot().transactions).toHaveLength(1);
    expect(store.raw()).toBe(historyJson([]));
    store.setFailure(false);
    const confirmed = state.prepareReset();
    if (!confirmed.ok) throw new Error(confirmed.error.message);
    expect(state.reset('examples', confirmed.data)).toEqual({ ok: true, data: 'saved' });
    expect(state.snapshot().totals.net).toBe(482050);
  });

  it('permite trabajar en memoria sin sobrescribir el dato corrupto', () => {
    const store = memoryStore('{dañado');
    const state = createState(
      new StorageManager(store.access),
      () => now,
      () => record(99).id,
    );
    expect(state.add(formInput())).toEqual({ ok: true, data: 'protected' });
    expect(store.raw()).toBe('{dañado');
    expect(state.snapshot().totals.net).toBe(12345);
    const confirmed = state.prepareReset();
    if (!confirmed.ok) throw new Error(confirmed.error.message);
    expect(state.reset('empty', confirmed.data)).toEqual({ ok: true, data: 'saved' });
    expect(store.raw()).toBe(historyJson([]));
    expect(state.snapshot().totals.net).toBe(0);
  });
});
