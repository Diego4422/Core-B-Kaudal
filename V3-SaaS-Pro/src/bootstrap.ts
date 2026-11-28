import { createApiClient } from './api/client';
import { createDispatcher } from './api/dispatch';
import { createRepository } from './api/repository';
import { startWorker } from './mocks/browser';
import { createPreferences } from './preferences';
import { createRuntime } from './runtime';
import { StorageManager } from './storage/StorageManager';

export async function bootstrap(origin: string) {
  const preferences = createPreferences();
  const settings = () => preferences.getState().simulation;

  if (window.isSecureContext && 'serviceWorker' in navigator) {
    try {
      const connection = await startWorker(origin, createRepository());
      return createRuntime(
        createApiClient(origin, settings, connection.send),
        preferences,
        'worker',
        undefined,
        connection,
      );
    } catch {
      // Disponibilidad del transporte: el repositorio temporal jamás consulta la clave guardada.
    }
  }

  const unavailable = new StorageManager(() => {
    throw new DOMException('Transporte temporal sin almacenamiento.', 'SecurityError');
  });
  const send = createDispatcher(createRepository(unavailable));
  return createRuntime(createApiClient(origin, settings, send), preferences, 'memory');
}
