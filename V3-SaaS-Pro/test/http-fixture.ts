import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect } from 'vitest';
import { createApiClient } from '../src/api/client';
import { createRepository } from '../src/api/repository';
import { createHandlers } from '../src/mocks/handlers';
import { createRuntime } from '../src/runtime';
import { createPreferences } from '../src/preferences';
import { StorageManager } from '../src/storage/StorageManager';
import { memoryStore, now, record } from './fixtures';

export const origin = 'http://kaudal.test';
export const url = `${origin}/api/transactions`;
export const clock = () => now;

export const server = setupServer();
const unexpected: string[] = [];
const clients = new Set<ReturnType<typeof createRuntime>['client']>();
beforeAll(() =>
  server.listen({
    onUnhandledFrame({ frame }) {
      unexpected.push(String(frame));
      throw new Error('Solicitud de prueba sin manejador MSW.');
    },
  }),
);
afterEach(async () => {
  try {
    for (const client of clients) {
      await client.cancelQueries();
      client.clear();
    }
    expect(unexpected).toEqual([]);
  } finally {
    clients.clear();
    unexpected.length = 0;
    server.resetHandlers();
  }
});
afterAll(() => server.close());

export function uiMemory(initial?: string) {
  let raw = initial ?? null;
  return {
    getItem: () => raw,
    setItem: (_key: string, value: string) => {
      raw = value;
    },
    removeItem: () => {
      raw = null;
    },
  };
}

export function fixture(initial: string | null, storage?: StorageManager) {
  const store = memoryStore(initial);
  let id = 20;
  const repo = createRepository(
    storage ?? new StorageManager(store.access),
    clock,
    () => record(id++).id,
  );
  server.use(...createHandlers(origin, repo));
  const preferences = createPreferences(uiMemory());
  const api = createApiClient(origin, () => preferences.getState().simulation);
  const runtime = createRuntime(api, preferences, 'worker', clock);
  clients.add(runtime.client);
  return { runtime, repo, store };
}

export function deferred() {
  let resolve = () => {};
  const promise = new Promise<void>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}
