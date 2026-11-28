import type { ApiClient } from './client';
import type { History } from './contracts';

export type CachedHistory = History & { provisional?: true };

export type Verification = 'ready' | 'uncertain' | 'review';
export const verificationKey = ['kaudal-v3', 'verification'] as const;

export const historyKey = ['kaudal-v3', 'transactions'] as const;

export function historyQuery(api: ApiClient) {
  return {
    queryKey: historyKey,
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<CachedHistory> => api.list(signal),
    retryOnMount: false,
  };
}
