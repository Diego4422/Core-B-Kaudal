// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import type { PropsWithChildren } from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { http } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { createDispatcher } from '../src/api/dispatch';
import { historyKey } from '../src/api/history-query';
import { useHistory } from '../src/hooks/useHistory';
import type { Command } from '../src/hooks/useHistory';
import type { History } from '../src/api/contracts';
import { StorageManager } from '../src/storage/StorageManager';
import { deferred, fixture, server, url } from './http-fixture';
import { formInput, historyJson, now, record } from './fixtures';

afterEach(cleanup);

async function mount(entries = [record()]) {
  const setup = fixture(historyJson(entries));
  const { runtime } = setup;
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={runtime.client}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useHistory(runtime), { wrapper });
  await waitFor(() => expect(hook.result.current.query.data).toBeDefined());
  function execute(command: Command) {
    let result: Promise<History> | undefined;
    act(() => {
      result = hook.result.current.execute(command);
    });
    if (!result) throw new Error('No se inició la operación.');
    return result;
  }
  return {
    ...setup,
    hook,
    execute,
    cached: () => runtime.client.getQueryData<History>(historyKey),
  };
}

describe('Serialización global y convergencia', () => {
  it('procesa primero el alta pendiente y luego el borrado sin perder la nueva transacción', async () => {
    const { execute, cached, repo, store } = await mount();
    const gate = deferred();
    const calls: string[] = [];
    const dispatch = createDispatcher(repo);
    server.use(
      http.post(url, async ({ request }) => {
        calls.push('alta');
        await gate.promise;
        return dispatch(request);
      }),
      http.delete(`${url}/:id`, ({ request }) => {
        calls.push('borrado');
        return dispatch(request);
      }),
    );

    const create = execute({ kind: 'create', input: formInput() });
    await waitFor(() =>
      expect(cached()?.transactions.some(({ id }) => id.startsWith('pending:'))).toBe(true),
    );
    const remove = execute({ kind: 'delete', id: record().id });
    await waitFor(() => expect(calls).toEqual(['alta']));
    expect(cached()?.transactions).toHaveLength(2);
    gate.resolve();

    await act(async () => {
      await Promise.all([create, remove]);
    });
    expect(calls).toEqual(['alta', 'borrado']);
    expect(cached()?.transactions.map(({ id }) => id)).toEqual([record(20).id]);
    expect(cached()).toEqual(repo.read());
    expect(store.writes()).toBe(2);
  });

  it('revierte la fallida antes de ejecutar el alta exitosa en espera', async () => {
    const original = record(1, { createdAt: new Date(now.getTime() - 60_000).toISOString() });
    const { execute, cached, repo, store } = await mount([original]);
    const gate = deferred();
    let writes = 0;
    server.use(
      http.post(url, async ({ request }) => {
        writes++;
        if (writes === 1) {
          await gate.promise;
          return Response.json(
            {
              ok: false,
              writeRejected: true,
              error: { code: 'failure', message: 'Error de prueba.' },
            },
            { status: 500 },
          );
        }
        return createDispatcher(repo)(request);
      }),
    );

    const failed = execute({ kind: 'create', input: formInput({ amount: '10' }) }).catch(
      (error: unknown) => error,
    );
    await waitFor(() => expect(writes).toBe(1));
    const successful = execute({ kind: 'create', input: formInput({ amount: '20' }) });
    gate.resolve();
    let failure: unknown;
    await act(async () => {
      [failure] = await Promise.all([failed, successful]);
    });
    expect(failure).toMatchObject({ rolledBack: true });
    expect(cached()?.transactions.map(({ amountCents }) => amountCents)).toEqual([2000, 12050]);
    expect(cached()).toEqual(repo.read());
    expect(store.writes()).toBe(1);
  });

  it.each(['201 incompatible', 'red perdida'] as const)(
    'confirma el alta guardada tras %s y bloquea la cola durante el GET',
    async (scenario) => {
      const { execute, cached, repo, store } = await mount();
      const dispatch = createDispatcher(repo);
      const checking = deferred();
      const release = deferred();
      const requests: string[] = [];
      server.use(
        http.post(url, async ({ request }) => {
          requests.push('alta');
          expect((await dispatch(request)).status).toBe(201);
          return scenario === 'red perdida'
            ? Response.error()
            : Response.json({ ok: true, data: [] }, { status: 201 });
        }),
        http.get(url, async ({ request }) => {
          requests.push('verificación');
          checking.resolve();
          await release.promise;
          return dispatch(request);
        }),
        http.delete(`${url}/:id`, ({ request }) => {
          requests.push('borrado');
          return dispatch(request);
        }),
      );
      const creating = execute({ kind: 'create', input: formInput() });
      await checking.promise;
      const deleting = execute({ kind: 'delete', id: record().id });
      expect(requests).toEqual(['alta', 'verificación']);
      release.resolve();
      await act(async () => {
        expect(await creating).toMatchObject({ reconciled: true });
        await deleting;
      });
      expect(requests).toEqual(['alta', 'verificación', 'borrado']);
      expect(cached()).toEqual(repo.read());
      expect(cached()?.transactions.map(({ id }) => id)).toEqual([record(20).id]);
      expect(store.writes()).toBe(2);
    },
  );

  it('converge si el borrado se aplica y luego la API devuelve HTTP 500', async () => {
    const { execute, cached, repo } = await mount();
    server.use(
      http.delete(`${url}/:id`, async ({ request }) => {
        expect((await createDispatcher(repo)(request)).ok).toBe(true);
        return new Response(null, { status: 500 });
      }),
    );
    await act(async () => {
      expect(await execute({ kind: 'delete', id: record().id })).toMatchObject({
        reconciled: true,
      });
    });
    expect(cached()).toEqual(repo.read());
    expect(cached()?.transactions).toEqual([]);
  });

  it('reconcilia un historial vacío tras un restablecimiento con respuesta truncada', async () => {
    const { execute, hook, cached, repo } = await mount();
    const plan = await hook.result.current.prepareReset();
    server.use(
      http.post(`${url}/reset`, async ({ request }) => {
        expect((await createDispatcher(repo)(request)).ok).toBe(true);
        return new Response('{', { status: 200 });
      }),
    );
    await act(async () => {
      expect(
        await execute({ kind: 'reset', input: { ticket: plan.ticket, kind: 'empty' } }),
      ).toMatchObject({ reconciled: true });
    });
    expect(cached()).toEqual(repo.read());
    expect(cached()?.transactions).toEqual([]);
  });

  it('bloquea escrituras en cola si falla además la lectura de reconciliación', async () => {
    const { execute, cached, hook, repo, runtime, store } = await mount();
    const dispatch = createDispatcher(repo);
    const reached = deferred();
    const release = deferred();
    let writes = 0;
    server.use(
      http.post(url, async ({ request }) => {
        writes++;
        reached.resolve();
        await release.promise;
        await dispatch(request);
        return Response.error();
      }),
      http.get(url, () => new Response(null, { status: 500 })),
    );
    const first = execute({ kind: 'create', input: formInput() }).catch((error: unknown) => error);
    await reached.promise;
    const second = execute({ kind: 'create', input: formInput() }).catch((error: unknown) => error);
    release.resolve();
    await act(async () => {
      const [failed, blocked] = await Promise.all([first, second]);
      expect(failed).toMatchObject({ message: expect.stringContaining('sin confirmar') });
      expect(blocked).toMatchObject({ message: expect.stringContaining('Revisa el historial') });
    });
    await waitFor(() => expect(hook.result.current.verification).toBe('uncertain'));
    expect(runtime.client.getQueryState(historyKey)?.isInvalidated).toBe(true);
    expect(cached()?.transactions).toHaveLength(1);
    expect(repo.read().transactions).toHaveLength(2);
    expect(store.writes()).toBe(1);
    expect(writes).toBe(1);
  });

  it('conserva el historial reconciliado y exige revisión si el resultado no se identifica', async () => {
    const { execute, cached, hook, repo, store } = await mount();
    server.use(http.post(url, () => new Response(null, { status: 500 })));
    await act(async () => {
      await expect(execute({ kind: 'create', input: formInput() })).rejects.toThrow(
        'Revisa los movimientos',
      );
    });
    await waitFor(() => expect(hook.result.current.verification).toBe('review'));
    expect(cached()).toEqual(repo.read());
    expect(store.writes()).toBe(0);
    await act(async () => {
      await expect(execute({ kind: 'create', input: formInput() })).rejects.toThrow(
        'Revisa el historial',
      );
    });
  });

  it('cancela un GET previo a la optimista y su respuesta anterior no sobrescribe la confirmación', async () => {
    const { hook, execute, cached, repo } = await mount();
    const requested = deferred();
    const gate = deferred();
    const stale = repo.read();
    server.use(
      http.get(url, async () => {
        requested.resolve();
        await gate.promise;
        return Response.json({ ok: true, data: stale });
      }),
    );
    act(() => hook.result.current.refresh());
    await requested.promise;
    const create = execute({ kind: 'create', input: formInput() });
    await act(async () => {
      await create;
    });
    expect(cached()?.transactions).toHaveLength(2);
    gate.resolve();
    await waitFor(() => expect(hook.result.current.query.isFetching).toBe(false));
    expect(cached()).toEqual(repo.read());
  });

  it('rechaza un restablecimiento preparado antes de un alta que estaba pendiente', async () => {
    const { hook, execute, cached, repo } = await mount();
    const plan = await hook.result.current.prepareReset();
    const reached = deferred();
    const gate = deferred();
    server.use(
      http.post(url, async ({ request }) => {
        reached.resolve();
        await gate.promise;
        return createDispatcher(repo)(request);
      }),
    );
    const create = execute({ kind: 'create', input: formInput() });
    await reached.promise;
    const resetting = execute({
      kind: 'reset',
      input: { ticket: plan.ticket, kind: 'empty' },
    }).catch((error: unknown) => error);
    gate.resolve();
    let outcome: unknown;
    await act(async () => {
      [, outcome] = await Promise.all([create, resetting]);
    });
    expect(outcome).toMatchObject({ original: { status: 409, code: 'stale-confirmation' } });
    expect(cached()?.transactions).toHaveLength(2);
    expect(cached()).toEqual(repo.read());
  });

  it('deshace la optimista si otra pestaña guarda antes de que concluya la alta', async () => {
    const { execute, cached, repo, store } = await mount();
    const gate = deferred();
    server.use(
      http.post(url, async ({ request }) => {
        await gate.promise;
        return createDispatcher(repo)(request);
      }),
    );
    const create = execute({ kind: 'create', input: formInput() }).catch((error: unknown) => error);
    await waitFor(() => expect(cached()?.transactions).toHaveLength(2));
    const external = new StorageManager(store.access);
    external.load(now);
    expect(external.save([record(), record(34)]).ok).toBe(true);
    gate.resolve();

    let outcome: unknown;
    await act(async () => {
      outcome = await create;
    });
    expect(outcome).toMatchObject({ rolledBack: true, original: { code: 'conflict' } });
    expect(cached()?.transactions.map(({ id }) => id)).toEqual([record().id]);
    expect(cached()?.persistence).toBe('conflict');
    expect(JSON.parse(store.raw() ?? '').transactions).toHaveLength(2);
    expect(cached()).toEqual(repo.read());
  });
});
