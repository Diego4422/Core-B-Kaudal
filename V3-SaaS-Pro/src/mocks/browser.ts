import { setupWorker } from 'msw/browser';
import type { Repository } from '../api/repository';
import { createHandlers } from './handlers';
import { waitForController, workerTransport } from './transport';

export async function startWorker(origin: string, repo: Repository) {
  const container = navigator.serviceWorker;
  const url = new URL('mockServiceWorker.js', document.baseURI);
  const worker = setupWorker(...createHandlers(origin, repo));
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let abandoned = false;
  const stop = () =>
    void Promise.resolve()
      .then(() => worker.stop())
      .catch(() => {});
  try {
    const startup = worker.start({
      quiet: true,
      serviceWorker: { url: url.pathname },
      onUnhandledFrame({ frame }) {
        const data = frame.data;
        if (
          !data ||
          typeof data !== 'object' ||
          !('request' in data) ||
          !(data.request instanceof Request)
        )
          return;
        const request = new URL(data.request.url);
        if (request.origin === origin && request.pathname.startsWith('/api/')) {
          throw new Error('Ruta de la API de demostración sin manejador.');
        }
      },
    });
    void startup.then(
      () => {
        if (abandoned) stop();
      },
      () => {},
    );
    const registration = await Promise.race([
      startup,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Tiempo de inicio agotado.')), 3500);
      }),
    ]);
    const controller = await waitForController(container, url.href, 1200);
    if (registration?.active !== controller) {
      throw new Error('El controlador activo no corresponde al registro de Kaudal.');
    }
    return workerTransport(container, controller);
  } catch (error) {
    abandoned = true;
    stop();
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
