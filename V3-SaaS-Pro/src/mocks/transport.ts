import { ApiError } from '../api/client';

export function waitForController(container: ServiceWorkerContainer, url: string, timeout: number) {
  return new Promise<ServiceWorker>((resolve, reject) => {
    let candidate: ServiceWorker | null = null;
    const unsubscribe = () => {
      clearTimeout(timer);
      candidate?.removeEventListener('statechange', check);
      container.removeEventListener('controllerchange', check);
    };
    function check() {
      const controller = container.controller;
      if (candidate !== controller) {
        candidate?.removeEventListener('statechange', check);
        candidate = controller;
        candidate?.addEventListener('statechange', check);
      }
      if (controller?.scriptURL !== url || controller.state !== 'activated') return;
      unsubscribe();
      resolve(controller);
    }
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error('Kaudal no recibió el control del Service Worker esperado.'));
    }, timeout);
    container.addEventListener('controllerchange', check);
    check();
  });
}

export function workerTransport(
  container: ServiceWorkerContainer,
  controller: ServiceWorker,
  fetchRequest = (request: Request) => fetch(request),
) {
  let lost = false;
  const available = () => {
    lost ||= container.controller !== controller || controller.state !== 'activated';
    return !lost;
  };
  const subscribe = (listener: () => void) => {
    const changed = () => {
      if (!available()) listener();
    };
    container.addEventListener('controllerchange', changed);
    controller.addEventListener('statechange', changed);
    return () => {
      container.removeEventListener('controllerchange', changed);
      controller.removeEventListener('statechange', changed);
    };
  };
  function lostControl(writeRejected: boolean) {
    return new ApiError(
      'transport',
      'worker-lost',
      'Se interrumpió el transporte local. Recarga Kaudal y revisa el historial antes de registrar otro movimiento.',
      undefined,
      writeRejected,
    );
  }
  return {
    available,
    subscribe,
    async send(request: Request) {
      if (!available()) throw lostControl(true);
      let unsubscribe = () => {};
      const lostResponse = new Promise<never>((_, reject) => {
        unsubscribe = subscribe(() => reject(lostControl(false)));
      });
      try {
        const response = await Promise.race([fetchRequest(request), lostResponse]);
        if (!available()) throw lostControl(false);
        return response;
      } catch (error) {
        if (!available()) throw lostControl(false);
        throw error;
      } finally {
        unsubscribe();
      }
    },
  };
}

export type WorkerTransport = ReturnType<typeof workerTransport>;
