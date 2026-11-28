import { setupWorker } from 'msw/browser';
import type { Repository } from '../api/repository';
import { createHandlers } from './handlers';

export async function startWorker(origin: string, repo: Repository) {
  const worker = setupWorker(...createHandlers(origin, repo));
  try {
    await worker.start({
      quiet: true,
      serviceWorker: { url: new URL('mockServiceWorker.js', document.baseURI).pathname },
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
  } catch (error) {
    worker.stop();
    throw error;
  }
}
