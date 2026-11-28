// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { StrictMode } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { useTransactions } from '../src/hooks/useTransactions';
import { StorageManager } from '../src/storage/StorageManager';
import { formInput, historyJson, memoryStore, now, record } from './fixtures';

const clock = () => now;

beforeAll(() => {
  if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      value(this: HTMLDialogElement) {
        this.setAttribute('open', '');
      },
    });
  }
  if (typeof HTMLDialogElement.prototype.close !== 'function') {
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      value(this: HTMLDialogElement) {
        this.removeAttribute('open');
      },
    });
  }
});
afterEach(cleanup);

function renderApp(initial: string | null = null) {
  const store = memoryStore(initial);
  let sequence = 20;
  const createStorage = () => new StorageManager(store.access);
  const user = userEvent.setup();
  render(
    <StrictMode>
      <App createStorage={createStorage} clock={clock} identify={() => record(sequence++).id} />
    </StrictMode>,
  );
  return { store, user, createStorage };
}

async function openForm(user: ReturnType<typeof userEvent.setup>) {
  const trigger = screen.getByRole('button', { name: 'Nuevo movimiento' });
  await user.click(trigger);
  return { trigger, dialog: within(screen.getByRole('dialog', { name: 'Nuevo movimiento' })) };
}

async function fill(
  user: ReturnType<typeof userEvent.setup>,
  dialog: ReturnType<typeof within>,
  data: {
    description: string;
    amount: string;
    category: string;
    expense?: boolean;
  },
) {
  if (data.expense) await user.click(dialog.getByRole('radio', { name: 'Gasto' }));
  await user.type(dialog.getByLabelText('Monto (USD)'), data.amount);
  await user.selectOptions(dialog.getByLabelText('Categoría'), data.category);
  await user.type(dialog.getByLabelText('Descripción'), data.description);
}

describe('Dashboard de V2', () => {
  it('hidrata una sola vez en StrictMode, muestra gráficos y navega al historial', async () => {
    const { store, user } = renderApp();
    expect(screen.getByRole('heading', { name: 'Resumen de caja' })).toBeVisible();
    expect(screen.getByTestId('balance')).toHaveTextContent('$4,820.50');
    expect(screen.getByRole('img', { name: /flujo de caja/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Gastos por categoría' })).toBeVisible();
    expect(store.writes()).toBe(1);
    await user.click(screen.getByRole('button', { name: 'Ver historial' }));
    expect(screen.getByRole('heading', { name: 'Movimientos', level: 1 })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Movimientos', current: 'page' })).toBeVisible();
    expect(screen.getByRole('table', { name: 'Movimientos' })).toBeInTheDocument();
  });

  it('valida campos, enfoca el primer error y devuelve el foco al cancelar con Escape', async () => {
    const { user, store } = renderApp();
    const { trigger, dialog } = await openForm(user);
    const amount = dialog.getByLabelText('Monto (USD)');
    expect(amount).toHaveFocus();
    await user.click(dialog.getByRole('button', { name: 'Guardar movimiento' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('Revisa los campos señalados.');
    expect(amount).toHaveFocus();
    expect(amount).toHaveAttribute('aria-invalid', 'true');
    expect(amount).toHaveAccessibleDescription(/decimales/);
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(store.writes()).toBe(1);
  });

  it('registra ingresos y gastos, actualiza saldos y gráficos y persiste sin dobles altas', async () => {
    const { user, store } = renderApp(historyJson([]));
    expect(screen.getByText('Sin movimientos registrados para graficar')).toBeVisible();
    const first = await openForm(user);
    await fill(user, first.dialog, {
      description: 'Consultoría local',
      amount: '80.20',
      category: 'services',
    });
    await user.click(first.dialog.getByRole('button', { name: 'Guardar movimiento' }));
    expect(first.trigger).toHaveFocus();
    expect(screen.getByTestId('balance')).toHaveTextContent('$80.20');
    expect(screen.getByRole('img', { name: /flujo de caja/i })).toBeInTheDocument();

    const second = await openForm(user);
    await fill(user, second.dialog, {
      description: 'Licencia local',
      amount: '25.50',
      category: 'software',
      expense: true,
    });
    expect(second.dialog.queryByRole('option', { name: 'Ventas' })).not.toBeInTheDocument();
    await user.click(second.dialog.getByRole('button', { name: 'Guardar movimiento' }));
    expect(screen.getByTestId('balance')).toHaveTextContent('$54.70');
    const spend = screen.getByRole('region', { name: 'Gastos por categoría' });
    expect(within(spend).getByText('$25.50')).toBeVisible();
    expect(within(spend).getByText(/100\.00 %/)).toBeVisible();
    expect(JSON.parse(store.raw() ?? '').transactions).toHaveLength(2);
    expect(store.writes()).toBe(2);
  });

  it('filtra por periodo en el resumen y separa los filtros y el neto del historial', async () => {
    const { user } = renderApp();
    await user.selectOptions(screen.getByLabelText('Periodo del resumen'), '7');
    expect(screen.getByRole('heading', { name: 'Balance neto del periodo' })).toBeVisible();
    expect(screen.getByTestId('balance')).toHaveTextContent('$6,390.50');
    await user.click(screen.getByRole('button', { name: 'Movimientos' }));
    await user.selectOptions(screen.getByLabelText('Periodo del historial'), '30');
    await user.type(screen.getByLabelText('Buscar'), 'consultoria');
    await user.selectOptions(screen.getByLabelText('Tipo'), 'income');
    await user.selectOptions(screen.getByLabelText('Categoría'), 'services');
    expect(screen.getByText('Mostrando 1 movimiento · Neto filtrado: +$1,800.00')).toBeVisible();
    await user.selectOptions(screen.getByLabelText('Tipo'), 'expense');
    expect(screen.getByText('Sin coincidencias')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    expect(screen.getByLabelText('Buscar')).toHaveFocus();
    expect(screen.getByLabelText('Periodo del historial')).toHaveValue('all');
    await user.click(screen.getByRole('button', { name: 'Resumen' }));
    expect(screen.getByTestId('balance')).toHaveTextContent('$6,390.50');
  });

  it('cancela y confirma la eliminación con foco al retirar el control', async () => {
    const { user, store } = renderApp(historyJson([record()]));
    await user.click(screen.getByRole('button', { name: 'Movimientos' }));
    const button = screen.getByRole('button', { name: /Eliminar movimiento: Asesoría web/ });
    await user.click(button);
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(button).toHaveFocus();
    expect(store.writes()).toBe(0);
    await user.click(button);
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar movimiento' }),
    );
    expect(screen.getByText('Todavía no hay movimientos')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Movimientos', level: 1 })).toHaveFocus();
    expect(store.raw()).toBe(historyJson([]));
  });

  it('mantiene el borrador cuando una escritura ajena produce conflicto', async () => {
    const { user, store, createStorage } = renderApp(historyJson([]));
    const entry = await openForm(user);
    await fill(user, entry.dialog, {
      description: 'Borrador conservado',
      amount: '25.20',
      category: 'sales',
    });
    const another = createStorage();
    another.load(now);
    expect(another.save([record()]).ok).toBe(true);
    await user.click(entry.dialog.getByRole('button', { name: 'Guardar movimiento' }));
    expect(entry.dialog.getByRole('alert')).toHaveTextContent('otra pestaña');
    expect(entry.dialog.getByLabelText('Descripción')).toHaveValue('Borrador conservado');
    expect(entry.dialog.getByLabelText('Monto (USD)')).toHaveValue('25.20');
    expect(store.raw()).toBe(historyJson([record()]));
    await user.click(entry.dialog.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Recarga Kaudal');
    expect(screen.getByTestId('balance')).toHaveTextContent('$0.00');
  });

  it('protege el original incompatible hasta confirmar un reemplazo informado', async () => {
    const { user, store } = renderApp('{historial dañado');
    expect(screen.getByRole('alert')).toHaveTextContent('permanece protegido');
    await user.click(screen.getByRole('button', { name: 'Iniciar historial vacío' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    expect(store.raw()).toBe('{historial dañado');
    await user.click(screen.getByRole('button', { name: 'Iniciar historial vacío' }));
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirmar reemplazo' }),
    );
    expect(store.raw()).toBe(historyJson([]));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('permite restablecer solo en memoria con confirmación cuando todo acceso está bloqueado', async () => {
    const source = historyJson([record()]);
    const store = memoryStore(source);
    const writes = vi.fn(store.access().setItem);
    const user = userEvent.setup();
    render(
      <StrictMode>
        <App
          clock={clock}
          createStorage={() =>
            new StorageManager(() => ({
              getItem() {
                throw new DOMException('Bloqueado', 'SecurityError');
              },
              setItem: writes,
            }))
          }
        />
      </StrictMode>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo leer');
    await user.click(screen.getByRole('button', { name: 'Restablecer con datos de ejemplo' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText(/Solo se sustituirá el historial temporal/)).toBeVisible();
    await user.click(dialog.getByRole('button', { name: 'Restablecer solo en memoria' }));
    expect(screen.getByTestId('balance')).toHaveTextContent('$4,820.50');
    expect(screen.getByRole('status')).toHaveTextContent('solo en memoria');
    expect(writes).not.toHaveBeenCalled();
    expect(store.raw()).toBe(source);
  });
});

describe('useTransactions', () => {
  it('crea una sola instancia por montaje y comparte las transacciones entre consultas y mutaciones', () => {
    const store = memoryStore(null);
    const buildStorage = vi.fn(() => new StorageManager(store.access));
    const { result } = renderHook(() => useTransactions(buildStorage, clock, () => record(80).id), {
      wrapper: StrictMode,
    });
    expect(buildStorage).toHaveBeenCalledTimes(1);
    expect(store.writes()).toBe(1);
    act(() => {
      result.current.add(formInput());
    });
    expect(result.current.snapshot?.transactions).toHaveLength(9);
    expect(store.writes()).toBe(2);
  });

  it('bloquea escrituras futuras tras restablecer en memoria aunque se recupere el acceso', () => {
    const raw = historyJson([record()]);
    const store = memoryStore(raw);
    let blocked = false;
    const buildStorage = () =>
      new StorageManager(() => {
        if (blocked) throw new DOMException('Bloqueado', 'SecurityError');
        return store.access();
      });
    const { result } = renderHook(() => useTransactions(buildStorage, clock, () => record(8).id));
    blocked = true;
    const plan = result.current.prepareReset();
    if (!plan.ok) throw new Error(plan.error.message);
    expect(plan.data.mode).toBe('memory');
    act(() => {
      result.current.reset('empty', plan.data);
    });
    blocked = false;
    act(() => {
      result.current.add(formInput());
    });
    expect(result.current.snapshot?.persistence).toBe('temporary');
    expect(result.current.snapshot?.transactions).toHaveLength(1);
    expect(store.raw()).toBe(raw);
    expect(store.writes()).toBe(0);
  });
});

describe('Regresiones visuales y de periodo · Orden 021-C', () => {
  it('dibuja cada gasto de ejemplo como fracción del total antes de redondear el texto', () => {
    renderApp();
    const spend = screen.getByRole('region', { name: 'Gastos por categoría' });
    const amounts = [
      ['Equipo y honorarios', 154000, '58.57 %'],
      ['Operación', 48000, '18.25 %'],
      ['Marketing', 42000, '15.97 %'],
      ['Software y herramientas', 18950, '7.21 %'],
    ] as const;
    for (const [label, cents, text] of amounts) {
      const row = within(spend).getByText(label).closest('li');
      if (!row) throw new Error('No se encontró la categoría.');
      expect(within(row).getByText(text)).toBeVisible();
      const width = Number(row.querySelector('.spend-value')?.getAttribute('width'));
      expect(width).toBeCloseTo((cents / 262950) * 100, 10);
      expect(width).not.toBe(Number.parseFloat(text));
    }
  });

  it('etiqueta intervalos de varios años y mantiene montos exactos en el detalle', async () => {
    const { user } = renderApp(
      historyJson([
        record(1, { date: '2023-12-31', amountCents: 111 }),
        record(2, { date: '2026-01-04', type: 'expense', category: 'other', amountCents: 777 }),
      ]),
    );
    const flow = screen.getByRole('region', { name: 'Flujo de caja' });
    expect(within(flow).getByText(/Totales por intervalo/)).toBeVisible();
    const labels = [...flow.querySelectorAll('.flow-interval')].map((node) =>
      [...node.querySelectorAll('tspan')].map(({ textContent }) => textContent),
    );
    expect(labels[0]).toEqual(['31 dic', '2023', '–1 may', '2024']);
    expect(labels.at(-1)).toEqual(['6 sep', '2025', '–4 ene', '2026', 'Parcial']);
    expect(new Set(labels.map((line) => line.join(' '))).size).toBe(6);
    await user.click(within(flow).getByText('Ver importes del flujo'));
    const row = within(flow)
      .getByRole('rowheader', { name: /Parcial \(121 días\)/ })
      .closest('tr');
    if (!row) throw new Error('No aparece el intervalo parcial en la tabla.');
    expect(within(row).getByRole('cell', { name: '$7.77' })).toBeVisible();
  });

  it('avisa de futuras excluidas en ambas vistas y conserva los registros al volver al acumulado', async () => {
    const original = historyJson([
      record(1, { description: 'Movimiento de hoy', amountCents: 300 }),
      record(2, { description: 'Movimiento futuro A', date: '2026-11-28', amountCents: 100 }),
      record(3, { description: 'Movimiento futuro B', date: '2026-11-29', amountCents: 200 }),
    ]);
    const { user, store } = renderApp(original);
    const notice = '2 movimientos con fecha posterior a hoy no incluidos en este periodo.';
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
    expect(screen.getByTestId('balance')).toHaveTextContent('$6.00');

    await user.selectOptions(screen.getByLabelText('Periodo del resumen'), '7');
    expect(screen.getByText(notice)).toBeVisible();
    expect(screen.getByTestId('balance')).toHaveTextContent('$3.00');
    await user.selectOptions(screen.getByLabelText('Periodo del resumen'), 'all');
    expect(screen.queryByText(notice)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Movimientos' }));
    expect(screen.getByText('Movimiento futuro A')).toBeVisible();
    await user.selectOptions(screen.getByLabelText('Periodo del historial'), '90');
    expect(screen.getByText(notice)).toBeVisible();
    expect(screen.queryByText('Movimiento futuro A')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
    expect(screen.getByText('Movimiento futuro A')).toBeVisible();
    expect(store.raw()).toBe(original);
    expect(store.writes()).toBe(0);
  });
});
