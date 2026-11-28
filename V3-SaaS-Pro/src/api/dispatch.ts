import { z } from 'zod';
import type { ApiResponse } from '../schemas/transaction.schema';
import { endpoint, rawFormSchema, resetSchema } from './contracts';
import type { Repository } from './repository';

function send<T>(result: ApiResponse<T>, status = 200) {
  if (result.ok) return Response.json(result, { status });
  const codes: Record<string, number> = {
    form: 422,
    limits: 422,
    invalid: 422,
    identity: 503,
    temporary: 503,
    unreadable: 503,
    protected: 409,
    conflict: 409,
    'stale-confirmation': 409,
    missing: 404,
    'route-not-found': 404,
    'invalid-request': 400,
    'simulated-http': 500,
    'simulated-network': 503,
  };
  const rejection = codes[result.error.code];
  return Response.json(rejection ? { ...result, writeRejected: true } : result, {
    status: rejection ?? 500,
  });
}

function fail(code: string, message: string) {
  return send({ ok: false, error: { code, message } });
}

function delay(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  if (!ms) return;
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', abort, { once: true });
  });
}

async function bodyOf(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    request.signal.throwIfAborted();
    return undefined;
  }
}

const idSchema = z.uuid();

export function createDispatcher(repo: Repository) {
  return async (request: Request): Promise<Response> => {
    const path = new URL(request.url).pathname;
    const { method, signal } = request;
    const mode = request.headers.get('X-Kaudal-Mode');
    const simulatedFailure = mode === 'http' || mode === 'network';
    await delay(
      request.headers.get('X-Kaudal-Latency') === '1' ? 850 : simulatedFailure ? 480 : 0,
      signal,
    );
    signal.throwIfAborted();
    if (mode === 'http')
      return fail('simulated-http', 'Error HTTP 500 simulado. El historial guardado se conservó.');
    if (mode === 'network')
      return fail(
        'simulated-network',
        'La petición de demostración se interrumpió antes de escribir.',
      );

    if (path === endpoint && method === 'GET') return send({ ok: true, data: repo.read() });
    if (path === endpoint && method === 'POST') {
      const parsed = rawFormSchema.safeParse(await bodyOf(request));
      signal.throwIfAborted();
      return parsed.success
        ? send(repo.create(parsed.data), 201)
        : fail('invalid-request', 'El movimiento tiene un formato incompatible.');
    }
    if (path === `${endpoint}/reset-plan` && method === 'GET') return send(repo.prepare());
    if (path === `${endpoint}/reset` && method === 'POST') {
      const parsed = resetSchema.safeParse(await bodyOf(request));
      signal.throwIfAborted();
      return parsed.success
        ? send(repo.reset(parsed.data))
        : fail('invalid-request', 'El restablecimiento requiere una confirmación válida.');
    }
    if (method === 'DELETE' && path.startsWith(`${endpoint}/`)) {
      const id = idSchema.safeParse(path.slice(endpoint.length + 1));
      return id.success
        ? send(repo.remove(id.data))
        : fail('invalid-request', 'El identificador de movimiento no es válido.');
    }
    return fail('route-not-found', 'La operación solicitada no está disponible.');
  };
}
