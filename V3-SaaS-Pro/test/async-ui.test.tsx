// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import './dialog-fixture';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { createDispatcher } from '../src/api/dispatch';
import { historyKey } from '../src/api/history-query';
import type { History, SimulationMode } from '../src/api/contracts';
import { historyJson, record } from './fixtures';
import { deferred, fixture, server, url } from './http-fixture';

afterEach(cleanup);

function mount(initial = historyJson([])) {
  const context = fixture(initial);
  const { runtime } = context;
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={runtime.client}>
      <App runtime={runtime} />
    </QueryClientProvider>,
  );
  return { ...context, user };
}

async function fill(user: ReturnType<typeof userEvent.setup>, amount = '10.00') {
  await user.click(await screen.findByRole('button', { name: 'Nuevo movimiento' }));
  const dialog = within(await screen.findByRole('dialog'));
  await user.type(dialog.getByLabelText('Monto (USD)'), amount);
  await user.selectOptions(dialog.getByLabelText('Categoría'), 'sales');
  await user.type(dialog.getByLabelText('Descripción'), 'Borrador de demostración');
  return dialog;
}

describe('Estados de consulta y formulario mediante MSW', () => {
  it('muestra skeleton, admite consulta vacía y vuelve a consultar tras un error de formato', async () => {
    const { runtime, repo } = fixture(historyJson([]));
    const user = userEvent.setup();
    const gate = deferred();
    let requests = 0;
    server.use(
      http.get(url, async ({ request }) => {
        requests++;
        if (requests === 1) {
          await gate.promise;
          return Response.json({ ok: true, data: ['incompatible'] });
        }
        return createDispatcher(repo)(request);
      }),
    );
    render(
      <QueryClientProvider client={runtime.client}>
        <App runtime={runtime} />
      </QueryClientProvider>,
    );
    expect(screen.getByText('Consultando historial')).toBeVisible();
    expect(document.querySelector('.skeleton')).toBeVisible();
    gate.resolve();
    expect(await screen.findByRole('alert')).toHaveTextContent('datos incompatibles');
    await user.click(screen.getByRole('button', { name: 'Reintentar consulta' }));
    expect(await screen.findByTestId('balance')).toHaveTextContent('$0.00');
    expect(runtime.client.getQueryData<History>(historyKey)?.transactions).toEqual([]);
    expect(requests).toBe(2);
  });

  it.each(['http', 'network'] as const)(
    'revierte el alta y conserva el borrador ante %s',
    async (mode: SimulationMode) => {
      const original = historyJson([record(1, { amountCents: 10000 })]);
      const { runtime, user, store } = mount(original);
      const balance = await screen.findByTestId('balance');
      expect(balance).toHaveTextContent('$100.00');
      act(() => runtime.preferences.getState().setSimulation({ mode, latency: false }));
      const dialog = await fill(user);
      await user.click(dialog.getByRole('button', { name: 'Guardar movimiento' }));

      await waitFor(() => expect(balance).toHaveTextContent('$110.00'));
      expect(screen.getByText(/Operación pendiente · Vista provisional/)).toBeInTheDocument();
      expect(document.querySelector('.flow-income title')?.textContent).toContain('$110.00');
      expect(await dialog.findByRole('alert')).toHaveTextContent(
        'Se revirtió la vista provisional',
      );
      expect(balance).toHaveTextContent('$100.00');
      expect(document.querySelector('.flow-income title')?.textContent).toContain('$100.00');
      expect(dialog.getByLabelText('Descripción')).toHaveValue('Borrador de demostración');
      expect(dialog.getByLabelText('Monto (USD)')).toHaveValue('10.00');
      expect(store.raw()).toBe(original);
      expect(store.writes()).toBe(0);
    },
  );

  it('bloquea un doble envío rápido y reconcilia el UUID tras el éxito', async () => {
    const { runtime, repo, user, store } = mount();
    await screen.findByTestId('balance');
    const gate = deferred();
    const invalidated = vi.spyOn(runtime.client, 'invalidateQueries');
    let posts = 0;
    server.use(
      http.post(url, async ({ request }) => {
        posts++;
        await gate.promise;
        return createDispatcher(repo)(request);
      }),
    );
    const dialog = await fill(user);
    const button = dialog.getByRole('button', { name: 'Guardar movimiento' });
    const form = button.closest('form');
    if (!form) throw new Error('Falta el formulario.');
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });

    await waitFor(() =>
      expect(runtime.client.getQueryData<History>(historyKey)?.transactions[0]?.id).toMatch(
        /^pending:/,
      ),
    );
    expect(button).toBeDisabled();
    await waitFor(() => expect(posts).toBe(1));
    gate.resolve();
    expect(await screen.findByText('Movimiento guardado.')).toBeVisible();
    expect(
      runtime.client.getQueryData<History>(historyKey)?.transactions.map(({ id }) => id),
    ).toEqual([record(20).id]);
    expect(store.writes()).toBe(1);
    expect(invalidated).toHaveBeenCalledWith({ queryKey: historyKey, refetchType: 'none' });
  });

  it('actualiza los KPIs y el gráfico tras un 201 incompatible sin invitar a repetir el alta', async () => {
    const { runtime, repo, user, store } = mount(historyJson([record(1, { amountCents: 10000 })]));
    const balance = await screen.findByTestId('balance');
    server.use(
      http.post(url, async ({ request }) => {
        expect((await createDispatcher(repo)(request)).ok).toBe(true);
        return Response.json({ ok: true, data: false }, { status: 201 });
      }),
    );
    const dialog = await fill(user);
    await user.click(dialog.getByRole('button', { name: 'Guardar movimiento' }));
    expect(await screen.findByText('Historial verificado. Movimiento guardado.')).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(balance).toHaveTextContent('$110.00');
    expect(document.querySelector('.flow-income title')?.textContent).toContain('$110.00');
    expect(runtime.client.getQueryData<History>(historyKey)).toEqual(repo.read());
    expect(store.writes()).toBe(1);
  });

  it('preserva el borrador y exige consultar y revisar el historial antes de reenviar', async () => {
    const { runtime, repo, user, store } = mount(historyJson([record(1, { amountCents: 10000 })]));
    const balance = await screen.findByTestId('balance');
    let posts = 0;
    const dispatch = createDispatcher(repo);
    server.use(
      http.post(url, async ({ request }) => {
        posts++;
        await dispatch(request);
        return Response.error();
      }),
      http.get(url, () => new Response(null, { status: 500 })),
    );
    const dialog = await fill(user);
    const submit = dialog.getByRole('button', { name: 'Guardar movimiento' });
    await user.click(submit);
    expect(await dialog.findByRole('alert')).toHaveTextContent('sin confirmar');
    expect(balance).toHaveTextContent('$100.00');
    expect(submit).toBeDisabled();
    expect(dialog.getByLabelText('Descripción')).toHaveValue('Borrador de demostración');
    await user.click(submit);
    expect(posts).toBe(1);

    await user.click(dialog.getByRole('button', { name: 'Revisar historial' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver al borrador' })).toBeDisabled();
    const recover = screen.getByRole('button', { name: 'Consultar historial para recuperar' });
    await user.click(recover);
    expect(
      screen.queryByRole('button', { name: 'Ya revisé el historial' }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(recover).toBeEnabled());
    server.use(http.get(url, ({ request }) => dispatch(request)));
    await user.click(recover);
    expect(await screen.findByText('Borrador de demostración')).toBeVisible();
    expect(runtime.client.getQueryData<History>(historyKey)).toEqual(repo.read());
    expect(screen.getByRole('button', { name: 'Volver al borrador' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Ya revisé el historial' }));
    await user.click(screen.getByRole('button', { name: 'Volver al borrador' }));
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(screen.getByLabelText('Descripción')).toHaveValue('Borrador de demostración');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    await user.click(screen.getByRole('button', { name: 'Resumen' }));
    expect(screen.getByTestId('balance')).toHaveTextContent('$110.00');
    expect(document.querySelector('.flow-income title')?.textContent).toContain('$110.00');
    expect(posts).toBe(1);
    expect(store.writes()).toBe(1);
  });

  it('N-01 muestra todo el historial durante la revisión de un ingreso con respuesta perdida', async () => {
    const expense = record(1, {
      type: 'expense',
      category: 'software',
      description: 'Gasto reciente',
    });
    const olderIncome = record(2, {
      date: '2026-10-01',
      description: 'Ingreso anterior al filtro',
    });
    const { runtime, repo, user, store } = mount(historyJson([expense, olderIncome]));
    await screen.findByTestId('balance');
    await user.click(screen.getByRole('button', { name: 'Movimientos' }));
    const history = within(screen.getByRole('region', { name: 'Historial de movimientos' }));
    await user.selectOptions(history.getByLabelText('Tipo', { exact: true }), 'expense');
    await user.selectOptions(history.getByLabelText('Categoría', { exact: true }), 'software');
    await user.selectOptions(history.getByLabelText('Periodo del historial'), '7');
    await user.type(history.getByRole('searchbox', { name: 'Buscar' }), 'Gasto');
    expect(screen.getByText('Gasto reciente')).toBeVisible();
    expect(screen.queryByText('Ingreso anterior al filtro')).not.toBeInTheDocument();

    const dispatch = createDispatcher(repo);
    server.use(
      http.post(url, async ({ request }) => {
        expect((await dispatch(request)).status).toBe(201);
        return Response.error();
      }),
      http.get(url, () => new Response(null, { status: 500 })),
    );
    const dialog = await fill(user);
    await user.click(dialog.getByRole('button', { name: 'Guardar movimiento' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent('sin confirmar');
    expect(repo.read().transactions).toHaveLength(3);
    await user.click(dialog.getByRole('button', { name: 'Revisar historial' }));

    const controls = [
      [history.getByRole('searchbox', { name: 'Buscar' }), ''],
      [history.getByLabelText('Tipo', { exact: true }), ''],
      [history.getByLabelText('Categoría', { exact: true }), ''],
      [history.getByLabelText('Periodo del historial'), 'all'],
    ] as const;
    for (const [control, value] of controls) {
      expect(control).toHaveValue(value);
      expect(control).toBeDisabled();
    }
    expect(screen.getByText('Ingreso anterior al filtro')).toBeVisible();
    expect(runtime.preferences.getState()).toMatchObject({
      historyPeriod: 'all',
      filters: { query: '', type: '', category: '' },
    });

    server.use(http.get(url, ({ request }) => dispatch(request)));
    await user.click(screen.getByRole('button', { name: 'Consultar historial para recuperar' }));
    expect(await screen.findByText('Borrador de demostración')).toBeVisible();
    expect(runtime.client.getQueryData<History>(historyKey)).toEqual(repo.read());
    await user.selectOptions(controls[1][0], 'expense');
    expect(controls[1][0]).toHaveValue('');
    expect(screen.getByText('Borrador de demostración')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Volver al borrador' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Ya revisé el historial' }));
    expect(controls[1][0]).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Volver al borrador' }));
    expect(screen.getByRole('dialog')).toBeVisible();
    expect(screen.getByLabelText('Descripción')).toHaveValue('Borrador de demostración');
    expect(store.writes()).toBe(1);
  });

  it('explica que la consulta manual lee esta sesión y mantiene la protección entre pestañas', async () => {
    const { runtime, user, store } = mount(historyJson([record()]));
    const balance = await screen.findByTestId('balance');
    const query = screen.getByRole('button', { name: 'Consultar historial' });
    expect(query).toHaveAccessibleDescription(
      'Consulta los datos de esta sesión. Recarga la página para ver cambios de otras pestañas.',
    );
    store.access().setItem('kaudal_v3_data', historyJson([record(), record(3)]));
    await user.click(query);
    await waitFor(() => expect(query).toBeEnabled());
    expect(balance).toHaveTextContent('$120.50');
    await expect(
      runtime.api.create({
        amount: '10',
        category: 'sales',
        date: '2026-11-27',
        description: 'Cambio en conflicto',
        type: 'income',
      }),
    ).rejects.toMatchObject({ code: 'conflict' });
  });

  it('revierte un borrado fallido y conserva la categoría y el gasto exactos', async () => {
    const expense = record(1, { type: 'expense', category: 'software', amountCents: 4550 });
    const { runtime, user, store } = mount(historyJson([expense]));
    await screen.findByTestId('balance');
    act(() => runtime.preferences.getState().setSimulation({ mode: 'http', latency: false }));
    await user.click(screen.getByRole('button', { name: 'Movimientos' }));
    await user.click(screen.getByRole('button', { name: /Eliminar movimiento: Asesoría web/ }));
    const dialog = within(screen.getByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: 'Eliminar movimiento' }));
    expect(await screen.findByText('Todavía no hay movimientos')).toBeInTheDocument();
    expect(await dialog.findByRole('alert')).toHaveTextContent('Se revirtió la vista provisional.');
    await user.click(dialog.getByRole('button', { name: 'Cancelar' }));
    await user.click(screen.getByRole('button', { name: 'Resumen' }));
    expect(screen.getByTestId('balance')).toHaveTextContent('-$45.50');
    expect(
      within(screen.getByRole('region', { name: 'Gastos por categoría' })).getByText('$45.50'),
    ).toBeVisible();
    expect(store.raw()).toBe(historyJson([expense]));
  });
});
