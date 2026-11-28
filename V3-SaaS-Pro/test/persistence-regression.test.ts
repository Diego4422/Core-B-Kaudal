import { describe, expect, it } from 'vitest';
import { filterTransactions } from '../src/domain/filters';
import { summarize } from '../src/domain/calculations';
import { createState } from '../src/state';
import { STORAGE_KEY, StorageManager } from '../src/storage/StorageManager';
import { formInput, historyJson, memoryStore, now, record } from './fixtures';

describe('Protección después de una lectura inicial fallida', () => {
  it('conserva tres movimientos originales aunque la lectura y la escritura vuelvan a funcionar', () => {
    const original = historyJson([record(1), record(2), record(3)]);
    const store = memoryStore(original);
    let blocked = true;
    const manager = new StorageManager(() => ({
      ...store.access(),
      getItem(key) {
        if (blocked) throw new DOMException('No disponible', 'SecurityError');
        return store.access().getItem(key);
      },
    }));
    const state = createState(
      manager,
      () => now,
      () => record(4).id,
    );

    expect(state.snapshot().persistence).toBe('unreadable');
    expect(state.prepareReset()).toEqual({ ok: true, data: { mode: 'memory' } });
    blocked = false;
    expect(state.add(formInput())).toEqual({ ok: true, data: 'unreadable' });
    expect(state.snapshot().transactions.map(({ id }) => id)).toEqual([record(4).id]);
    expect(store.raw()).toBe(original);
    expect(store.writes()).toBe(0);
  });

  it('retiene la protección y los cambios temporales si el reemplazo confirmado falla', () => {
    const original = historyJson([record(1), record(2), record(3)]);
    const store = memoryStore(original);
    let blocked = true;
    const state = createState(
      new StorageManager(() => {
        if (blocked) throw new DOMException('Bloqueado', 'SecurityError');
        return store.access();
      }),
      () => now,
      () => record(4).id,
    );
    blocked = false;
    expect(state.add(formInput()).ok).toBe(true);
    const before = state.snapshot();
    const confirmation = state.prepareReset();
    if (!confirmation.ok) throw new Error(confirmation.error.message);

    store.setFailure(true);
    expect(state.reset('empty', confirmation.data)).toMatchObject({
      ok: false,
      error: { code: 'temporary' },
    });
    expect(state.snapshot()).toEqual(before);
    store.setFailure(false);
    expect(state.remove(record(4).id)).toEqual({ ok: true, data: 'unreadable' });
    expect(store.raw()).toBe(original);
    expect(store.writes()).toBe(0);
    expect(state.reset('empty', confirmation.data)).toEqual({ ok: true, data: 'saved' });
    expect(store.raw()).toBe(historyJson([]));
  });
});

describe('Conflictos optimistas sobre el mismo historial', () => {
  function tabs(initial = historyJson([record()])) {
    const store = memoryStore(initial);
    const sessionA = createState(
      new StorageManager(store.access),
      () => now,
      () => record(2).id,
    );
    const sessionB = createState(
      new StorageManager(store.access),
      () => now,
      () => record(3).id,
    );
    return { store, sessionA, sessionB };
  }

  it('rechaza el registro desactualizado, conserva sus KPIs y permite registrar después de recargar', () => {
    const { store, sessionA, sessionB } = tabs();
    const before = sessionB.snapshot();
    expect(sessionA.add(formInput({ description: 'Desde A' }))).toEqual({
      ok: true,
      data: 'saved',
    });
    const afterA = store.raw();
    expect(sessionB.add(formInput({ description: 'Desde B' }))).toMatchObject({
      ok: false,
      error: { code: 'conflict' },
    });
    expect(sessionB.snapshot()).toEqual(before);
    expect(store.raw()).toBe(afterA);
    expect(store.writes()).toBe(1);

    const reloaded = createState(
      new StorageManager(store.access),
      () => now,
      () => record(3).id,
    );
    expect(
      reloaded.snapshot().transactions.some(({ description }) => description === 'Desde A'),
    ).toBe(true);
    expect(reloaded.add(formInput({ description: 'Desde B' }))).toEqual({
      ok: true,
      data: 'saved',
    });
    expect(reloaded.snapshot().transactions).toHaveLength(3);
  });

  it('rechaza eliminar desde un historial desactualizado sin tocar la memoria', () => {
    const { store, sessionA, sessionB } = tabs();
    const before = sessionB.snapshot();
    expect(sessionA.add(formInput()).ok).toBe(true);
    const latest = store.raw();
    expect(sessionB.remove(record().id)).toMatchObject({ ok: false, error: { code: 'conflict' } });
    expect(sessionB.snapshot()).toEqual(before);
    expect(store.raw()).toBe(latest);
  });

  it.each(['empty', 'examples'] as const)(
    'cancela un reemplazo %s si otra sesión escribió después de abrir la confirmación',
    (kind) => {
      const { store, sessionA, sessionB } = tabs();
      const before = sessionB.snapshot();
      const confirmation = sessionB.prepareReset();
      if (!confirmation.ok) throw new Error(confirmation.error.message);
      expect(sessionA.add(formInput()).ok).toBe(true);
      const latest = store.raw();

      expect(sessionB.reset(kind, confirmation.data)).toMatchObject({
        ok: false,
        error: { code: 'conflict' },
      });
      expect(sessionB.prepareReset()).toMatchObject({ ok: false, error: { code: 'conflict' } });
      expect(sessionB.snapshot()).toEqual(before);
      expect(store.raw()).toBe(latest);
    },
  );

  it('detecta una escritura externa anterior a la apertura del diálogo', () => {
    const { store, sessionA, sessionB } = tabs();
    const before = sessionB.snapshot();
    expect(sessionA.add(formInput()).ok).toBe(true);
    expect(sessionB.prepareReset()).toMatchObject({ ok: false, error: { code: 'conflict' } });
    expect(sessionB.snapshot()).toEqual(before);
    expect(store.writes()).toBe(1);
  });

  it('conserva la versión conocida tras un fallo temporal y detecta el conflicto en la siguiente operación', () => {
    const { store, sessionA, sessionB } = tabs();
    store.setFailure(true);
    expect(sessionB.add(formInput({ description: 'Temporal en B' }))).toEqual({
      ok: true,
      data: 'temporary',
    });
    const temporary = sessionB.snapshot();
    store.setFailure(false);
    expect(sessionA.add(formInput({ description: 'Guardado en A' }))).toEqual({
      ok: true,
      data: 'saved',
    });
    const latest = store.raw();

    expect(sessionB.remove(record().id)).toMatchObject({ ok: false, error: { code: 'conflict' } });
    expect(sessionB.snapshot()).toEqual(temporary);
    expect(store.raw()).toBe(latest);
  });
});

describe('Historial local y validación de entradas', () => {
  it('conserva un movimiento del 28 al volver al día 27 y añadir uno nuevo el 27', () => {
    const store = memoryStore(historyJson([]));
    const later = new Date(2026, 10, 28, 12);
    const previous = createState(
      new StorageManager(store.access),
      () => later,
      () => record(1).id,
    );
    expect(previous.add(formInput({ date: '2026-11-28' })).ok).toBe(true);

    const current = createState(
      new StorageManager(store.access),
      () => now,
      () => record(2).id,
    );
    expect(current.snapshot().persistence).toBe('saved');
    expect(current.snapshot().transactions[0].date).toBe('2026-11-28');
    expect(current.add(formInput({ date: '2026-11-28' }))).toMatchObject({
      ok: false,
      fields: { date: expect.stringContaining('posterior') },
    });
    expect(current.add(formInput({ date: '2026-02-29' }))).toMatchObject({
      ok: false,
      fields: { date: expect.stringContaining('válida') },
    });
    expect(current.add(formInput()).ok).toBe(true);
    const loaded = new StorageManager(store.access).load(now);
    expect(loaded.transactions.map(({ date }) => date)).toEqual(['2026-11-28', '2026-11-27']);
  });

  it('captura fallos del generador de UUID y conserva el contenido y los KPIs', () => {
    const original = historyJson([record()]);
    const store = memoryStore(original);
    const state = createState(
      new StorageManager(store.access),
      () => now,
      () => {
        throw new TypeError('UUID unavailable');
      },
    );
    const before = state.snapshot();

    expect(state.add(formInput())).toMatchObject({
      ok: false,
      error: { code: 'identity', message: expect.stringContaining('HTTPS') },
    });
    expect(store.raw()).toBe(original);
    expect(store.writes()).toBe(0);
    expect(state.snapshot()).toEqual(before);
  });

  it.each(['', 'null', '[]', '{"schemaVersion":1,"transactions":null}'])(
    'preserva el contenido incompatible %j',
    (raw) => {
      const store = memoryStore(raw);
      const manager = new StorageManager(store.access);
      expect(manager.load(now).persistence).toBe('protected');
      expect(manager.save([]).ok).toBe(false);
      expect(store.raw()).toBe(raw);
    },
  );

  it('trata como ilegible una respuesta de almacenamiento que no sea cadena ni null', () => {
    const store = memoryStore(historyJson([record()]));
    Object.defineProperty(store.access(), 'getItem', { value: () => 42 });
    const manager = new StorageManager(store.access);
    expect(manager.load(now).persistence).toBe('unreadable');
    expect(manager.save([]).ok).toBe(false);
    expect(store.writes()).toBe(0);
  });

  it('preserva el registro completo si contiene propiedades desconocidas', () => {
    const raw = historyJson([{ ...record(), ...{ datoAdicional: 'conservar' } }]);
    const store = memoryStore(raw);
    const state = createState(
      new StorageManager(store.access),
      () => now,
      () => record(2).id,
    );
    expect(state.snapshot().persistence).toBe('protected');
    expect(state.add(formInput())).toEqual({ ok: true, data: 'protected' });
    expect(store.raw()).toBe(raw);
    expect(store.writes()).toBe(0);
  });

  it('aplica un borrado fallido solo en memoria y conserva la copia original', () => {
    const raw = historyJson([record()]);
    const store = memoryStore(raw);
    const state = createState(new StorageManager(store.access), () => now);
    store.setFailure(true);

    expect(state.remove(record().id)).toEqual({ ok: true, data: 'temporary' });
    expect(state.snapshot().totals.net).toBe(0);
    expect(store.access().getItem(STORAGE_KEY)).toBe(raw);
  });

  it('mantiene el balance global y calcula un neto filtrado diferente a partir del subconjunto', () => {
    const store = memoryStore(
      historyJson([
        record(),
        record(2, {
          type: 'expense',
          category: 'software',
          amountCents: 3111,
          description: 'Licencias',
        }),
      ]),
    );
    const state = createState(new StorageManager(store.access), () => now);
    const filtered = filterTransactions(state.snapshot().transactions, {
      query: '',
      type: 'expense',
      category: 'software',
    });

    expect(summarize(filtered).net).toBe(-3111);
    expect(state.snapshot().totals.net).toBe(8939);
    expect(state.snapshot().transactions).toHaveLength(2);
  });
});
