import { http } from 'msw';
import { describe, expect, it } from 'vitest';
import { createApiClient } from '../src/api/client';
import { createDispatcher } from '../src/api/dispatch';
import { createRepository } from '../src/api/repository';
import { STORAGE_KEY, StorageManager } from '../src/storage/StorageManager';
import { fixture, server, url, origin, deferred, clock } from './http-fixture';
import { formInput, historyJson, memoryStore, now, record } from './fixtures';

describe('Contrato HTTP compartido y persistencia', () => {
  it('consulta un historial vacío persistido, registra y elimina por UUID definitivo', async () => {
    const {
      runtime: { api },
      store,
    } = fixture(historyJson([]));
    expect(await api.list()).toEqual({ transactions: [], persistence: 'saved' });
    const created = await api.create(formInput());
    expect(created.id).toBe(record(20).id);
    expect(created.history.transactions).toHaveLength(1);
    expect((await api.list()).transactions[0].amountCents).toBe(12345);
    expect(await api.remove(created.id)).toEqual({ transactions: [], persistence: 'saved' });
    await expect(api.remove(created.id)).rejects.toMatchObject({
      kind: 'http',
      status: 404,
      code: 'missing',
    });
    expect(store.raw()).toBe(historyJson([]));
  });

  it('rechaza claves extra, formatos incompatibles y futuras sin escribir', async () => {
    const initial = historyJson([record()]);
    const {
      runtime: { api },
      store,
    } = fixture(initial);
    await expect(api.create({ ...formInput(), ...{ unexpected: true } })).rejects.toMatchObject({
      kind: 'http',
      status: 400,
      code: 'invalid-request',
    });
    await expect(api.create(formInput({ date: '2026-11-28' }))).rejects.toMatchObject({
      status: 422,
      code: 'form',
    });
    await expect(api.remove('pending:1')).rejects.toMatchObject({
      status: 400,
      code: 'invalid-request',
    });
    expect(store.raw()).toBe(initial);
    expect(store.writes()).toBe(0);
  });

  it('distingue HTTP, red y respuestas Zod inválidas y se recupera después', async () => {
    const { runtime } = fixture(historyJson([]));
    runtime.preferences.getState().setSimulation({ mode: 'http', latency: false });
    await expect(runtime.api.list()).rejects.toMatchObject({
      kind: 'http',
      status: 500,
      code: 'simulated-http',
    });
    runtime.preferences.getState().setSimulation({ mode: 'network', latency: false });
    await expect(runtime.api.list()).rejects.toMatchObject({
      kind: 'network',
      code: 'simulated-network',
      writeRejected: true,
    });
    runtime.preferences.getState().setSimulation({ mode: 'normal', latency: false });
    expect((await runtime.api.list()).transactions).toEqual([]);

    server.use(
      http.get(url, () => Response.json({ ok: true, data: { transactions: [{ id: 4 }] } })),
    );
    await expect(runtime.api.list()).rejects.toMatchObject({
      kind: 'invalid',
      code: 'invalid-response',
    });
  });

  it('cancela un GET pendiente con AbortSignal sin tratarlo como un fallo de red', async () => {
    const {
      runtime: { api },
    } = fixture(historyJson([]));
    const requested = deferred();
    const release = deferred();
    const controller = new AbortController();
    server.use(
      http.get(url, async () => {
        requested.resolve();
        await release.promise;
        return Response.json({ ok: true, data: { transactions: [], persistence: 'saved' } });
      }),
    );

    const result = api.list(controller.signal);
    const asserted = expect(result).rejects.toMatchObject({ name: 'AbortError' });
    await requested.promise;
    controller.abort();
    release.resolve();
    await asserted;
  });

  it('conserva los datos de un fallo de lectura inicial aunque el acceso vuelva', async () => {
    const initial = historyJson([record(1), record(2), record(3)]);
    const original = memoryStore(initial);
    let blocked = true;
    const storage = new StorageManager(() => {
      if (blocked) throw new DOMException('Bloqueado', 'SecurityError');
      return original.access();
    });
    const {
      runtime: { api },
    } = fixture(initial, storage);
    expect((await api.list()).persistence).toBe('unreadable');
    blocked = false;
    expect((await api.create(formInput())).history.persistence).toBe('unreadable');
    expect(original.raw()).toBe(initial);
    expect(original.writes()).toBe(0);
  });

  it('honra protección estricta, cuota y reemplazo exclusivamente temporal R-01', async () => {
    const original = historyJson([record()]);
    const store = memoryStore(original);
    let blocked = false;
    const manager = new StorageManager(() => {
      if (blocked) throw new DOMException('Bloqueado', 'SecurityError');
      return store.access();
    });
    const {
      runtime: { api },
    } = fixture(original, manager);
    expect((await api.list()).transactions).toHaveLength(1);
    store.setFailure(true);
    expect((await api.create(formInput())).history.persistence).toBe('temporary');
    blocked = true;
    const ticket = await api.prepareReset();
    expect(ticket.mode).toBe('memory');
    blocked = false;
    store.setFailure(false);
    expect((await api.reset({ ticket: ticket.ticket, kind: 'empty' })).transactions).toEqual([]);
    await api.create(formInput());
    expect(store.raw()).toBe(original);
    expect(store.writes()).toBe(0);
    expect(JSON.parse(store.access().getItem(STORAGE_KEY) ?? '').transactions).toHaveLength(1);
  });

  it('usa el mismo contrato en el transporte temporal sin acceder a datos persistidos', async () => {
    const unavailable = new StorageManager(() => {
      throw new DOMException('Bloqueado', 'SecurityError');
    });
    const repo = createRepository(unavailable, clock, () => record(7).id);
    const api = createApiClient(origin, undefined, createDispatcher(repo));
    expect((await api.list()).persistence).toBe('unreadable');
    expect((await api.create(formInput())).id).toBe(record(7).id);
    const ticket = await api.prepareReset();
    expect(ticket.mode).toBe('memory');
    expect((await api.reset({ kind: 'empty', ticket: ticket.ticket })).transactions).toEqual([]);
  });

  it('rechaza una confirmación persistente cambiada fuera de la sesión', async () => {
    const initial = historyJson([record()]);
    const {
      runtime: { api },
      store,
    } = fixture(initial);
    const ticket = await api.prepareReset();
    const another = new StorageManager(store.access);
    another.load(now);
    expect(another.save([record(), record(4)]).ok).toBe(true);
    await expect(api.reset({ kind: 'empty', ticket: ticket.ticket })).rejects.toMatchObject({
      status: 409,
      code: 'conflict',
    });
    expect((await api.list()).persistence).toBe('conflict');
    expect(JSON.parse(store.raw() ?? '').transactions).toHaveLength(2);
  });
});
