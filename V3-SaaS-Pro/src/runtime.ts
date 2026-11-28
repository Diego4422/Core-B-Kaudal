import { QueryClient } from '@tanstack/react-query';
import type { ApiClient } from './api/client';
import type { WorkerTransport } from './mocks/transport';
import type { PreferencesStore } from './preferences';

function createQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  let pending = 0;
  return {
    enqueue<T>(task: () => Promise<T>) {
      pending++;
      const result = tail.then(task).finally(() => {
        pending--;
      });
      tail = result.catch(() => {});
      return result;
    },
    busy: () => pending > 0,
  };
}

export function createRuntime(
  api: ApiClient,
  preferences: PreferencesStore,
  transport: 'worker' | 'memory' = 'worker',
  clock = () => new Date(),
  connection?: WorkerTransport,
) {
  return {
    api,
    preferences,
    transport,
    connection,
    clock,
    queue: createQueue(),
    client: new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: Infinity,
          retry: false,
          refetchOnMount: false,
          refetchOnWindowFocus: false,
          refetchOnReconnect: false,
          networkMode: 'always',
        },
        mutations: { retry: false, networkMode: 'always' },
      },
    }),
  };
}

export type Runtime = ReturnType<typeof createRuntime>;
