// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from '../src/api/client';
import { bootstrap } from '../src/bootstrap';
import { waitForController, workerTransport } from '../src/mocks/transport';
import { STORAGE_KEY } from '../src/storage/StorageManager';
import { formInput, historyJson, record } from './fixtures';

const mocked = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn() }));
vi.mock('msw/browser', () => ({ setupWorker: () => mocked }));
afterEach(() => {
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const expectedUrl = new URL('mockServiceWorker.js', document.baseURI).href;
const origin = location.origin;

function worker(scriptURL = expectedUrl, state: ServiceWorkerState = 'activated') {
  return Object.assign(new EventTarget(), { scriptURL, state });
}

function workers(current: EventTarget | null) {
  const container = Object.assign(new EventTarget(), { controller: current });
  const asContainer = container as unknown as ServiceWorkerContainer;
  return {
    property: asContainer,
    control(next: ReturnType<typeof worker> | null) {
      container.controller = next;
      container.dispatchEvent(new Event('controllerchange'));
    },
  };
}

function browser(serviceWorker: ServiceWorkerContainer) {
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('navigator', { serviceWorker });
  mocked.stop.mockResolvedValue(undefined);
}

describe('Control efectivo del transporte simulado', () => {
  it('habilita el transporte solo tras verificar el controlador activo del registro esperado', async () => {
    const active = worker();
    browser(workers(active).property);
    mocked.start.mockResolvedValue({ active });
    const runtime = await bootstrap(origin);
    expect(runtime.transport).toBe('worker');
    expect(runtime.connection?.available()).toBe(true);
  });

  it('espera a la asignación y activación del controlador correcto', async () => {
    const initial = workers(worker(origin + '/otro-worker.js'));
    const expected = worker(expectedUrl, 'activating');
    const pending = waitForController(initial.property, expectedUrl, 200);
    initial.control(expected);
    expected.state = 'activated';
    expected.dispatchEvent(new Event('statechange'));
    await expect(pending).resolves.toBe(expected);
  });

  it.each(['sin controlador', 'controlador ajeno', 'inicio fallido', 'inicio pendiente'])(
    'abre el repositorio temporal con %s sin leer ni modificar el original',
    async (scenario) => {
      vi.useFakeTimers();
      const stored = historyJson([record()]);
      localStorage.setItem(STORAGE_KEY, stored);
      const read = vi.spyOn(Storage.prototype, 'getItem');
      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);
      const unrelated =
        scenario === 'controlador ajeno' ? worker(origin + '/otro-worker.js') : null;
      browser(workers(unrelated).property);
      if (scenario === 'inicio fallido')
        mocked.start.mockRejectedValue(new Error('Registro denegado'));
      else if (scenario === 'inicio pendiente') mocked.start.mockReturnValue(new Promise(() => {}));
      else mocked.start.mockResolvedValue({ active: worker() });
      const starting = bootstrap(origin);
      await vi.runAllTimersAsync();
      const runtime = await starting;
      expect(runtime.transport).toBe('memory');
      expect((await runtime.api.list()).transactions).toEqual([]);
      const plan = await runtime.api.prepareReset();
      expect((await runtime.api.reset({ ticket: plan.ticket, kind: 'empty' })).persistence).toBe(
        'unreadable',
      );
      expect(read).not.toHaveBeenCalledWith(STORAGE_KEY);
      expect(localStorage.getItem(STORAGE_KEY)).toBe(stored);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(mocked.stop).toHaveBeenCalled();
      read.mockRestore();
    },
  );

  it('distingue pérdida de control antes y después de enviar una escritura', async () => {
    const active = worker();
    const container = workers(active);
    let complete: (value: Response) => void = () => {};
    const fetchRequest = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          complete = resolve;
        }),
    );
    const transport = workerTransport(
      container.property,
      active as unknown as ServiceWorker,
      fetchRequest,
    );
    const changed = vi.fn();
    const unsubscribe = transport.subscribe(changed);
    const api = createApiClient(origin, undefined, transport.send);
    const pending = api.create(formInput());
    container.control(null);
    expect(changed).toHaveBeenCalledOnce();
    expect(transport.available()).toBe(false);
    await expect(pending).rejects.toMatchObject({
      kind: 'transport',
      code: 'worker-lost',
      writeRejected: false,
    });
    complete(Response.json({ ok: true }));
    container.control(active);
    await expect(api.create(formInput())).rejects.toMatchObject({
      kind: 'transport',
      writeRejected: true,
    });
    await expect(api.reconcile()).rejects.toMatchObject({ kind: 'transport' });
    expect(fetchRequest).toHaveBeenCalledOnce();
    unsubscribe();
  });

  it.each([200, 404])(
    'clasifica el HTML inesperado %s como fallo de transporte sin garantía de rechazo',
    async (status) => {
      const api = createApiClient(
        origin,
        undefined,
        async () =>
          new Response('<html>Inicio</html>', {
            status,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          }),
      );
      await expect(api.create(formInput())).rejects.toMatchObject({
        kind: 'transport',
        code: 'unexpected-html',
        status,
        writeRejected: false,
      });
    },
  );
});
