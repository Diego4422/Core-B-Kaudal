import type { z } from 'zod';
import {
  createdSchema,
  endpoint,
  failureSchema,
  historySchema,
  normalSimulation,
  resetTicketSchema,
  successSchema,
} from './contracts';
import type { RawForm, ResetInput, Simulation } from './contracts';

export type Send = (request: Request) => Promise<Response>;

export class ApiError extends Error {
  constructor(
    readonly kind: 'http' | 'network' | 'invalid' | 'transport',
    readonly code: string,
    message: string,
    readonly status?: number,
    readonly writeRejected = false,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function createApiClient(
  origin: string,
  simulation: () => Simulation = () => normalSimulation,
  send: Send = (request) => fetch(request),
) {
  async function call<T extends z.ZodType>(
    path: string,
    schema: T,
    method: 'GET' | 'POST' | 'DELETE' = 'GET',
    body?: object,
    signal?: AbortSignal,
    settings = simulation(),
  ): Promise<z.output<T>> {
    const request = new Request(new URL(path, origin), {
      method,
      signal,
      headers: {
        'X-Kaudal-Mode': settings.mode,
        'X-Kaudal-Latency': settings.latency ? '1' : '0',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    let response: Response;
    try {
      response = await send(request);
    } catch (error) {
      if (
        error instanceof ApiError ||
        signal?.aborted ||
        (error instanceof Error && error.name === 'AbortError')
      )
        throw error;
      throw new ApiError('network', 'network', 'La petición de demostración se interrumpió.');
    }
    if (response.headers.get('Content-Type')?.includes('text/html')) {
      throw new ApiError(
        'transport',
        'unexpected-html',
        'El transporte local devolvió una página en vez del historial. Vuelve a consultar.',
        response.status,
      );
    }
    if (response.type === 'error') {
      throw new ApiError('network', 'network', 'La petición de demostración se interrumpió.');
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch (error) {
      if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) throw error;
    }

    if (!response.ok) {
      const parsed = failureSchema.safeParse(payload);
      const code = parsed.data?.error.code ?? 'http';
      throw new ApiError(
        code === 'simulated-network' && parsed.data?.writeRejected ? 'network' : 'http',
        code,
        parsed.data?.error.message ??
          `La API de demostración respondió con HTTP ${response.status}.`,
        response.status,
        parsed.data?.writeRejected === true,
      );
    }

    const envelope = successSchema.safeParse(payload);
    const parsed = envelope.success ? schema.safeParse(envelope.data.data) : null;
    if (!parsed?.success) {
      throw new ApiError(
        'invalid',
        'invalid-response',
        'La API de demostración devolvió datos incompatibles.',
      );
    }
    return parsed.data;
  }

  return {
    list: (signal?: AbortSignal) => call(endpoint, historySchema, 'GET', undefined, signal),
    reconcile: (signal?: AbortSignal) =>
      call(endpoint, historySchema, 'GET', undefined, signal, normalSimulation),
    create: (input: RawForm) => call(endpoint, createdSchema, 'POST', input),
    remove: (id: string) => call(`${endpoint}/${encodeURIComponent(id)}`, historySchema, 'DELETE'),
    prepareReset: () => call(`${endpoint}/reset-plan`, resetTicketSchema),
    reset: (input: ResetInput) => call(`${endpoint}/reset`, historySchema, 'POST', input),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
