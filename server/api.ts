import { readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ContractError } from '../shared/contract.ts';
import { MockThermostat } from '../shared/mockThermostat.ts';

const MAX_BODY_BYTES = 8 * 1024;
const UPSTREAM_TIMEOUT_MS = 4000;
const ROUTES: Record<string, string[]> = {
  '/api/status': ['GET'],
  '/api/control': ['POST'],
  '/api/schedule': ['GET', 'PUT'],
};

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Backend = (method: string, path: string, body: string) => Promise<{ status: number; json: string }>;

export interface ApiOptions {
  /** Real thermostat to forward to. Empty means: use the mock. */
  thermostatUrl?: string;
  /** Where the mock keeps its state between restarts. */
  mockStateFile?: string;
}

/** Handles /api/*. Resolves to false when the request is not for the API. */
export function createApiHandler(options: ApiOptions) {
  const backend = options.thermostatUrl
    ? proxyBackend(options.thermostatUrl)
    : mockBackend(options.mockStateFile);

  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const path = (req.url ?? '/').split('?')[0]!;
    if (path !== '/api' && !path.startsWith('/api/')) return false;
    try {
      const methods = ROUTES[path];
      if (!methods) throw new HttpError(404, 'not found');
      const method = req.method ?? 'GET';
      if (!methods.includes(method)) throw new HttpError(405, 'method not allowed');
      // Requiring JSON makes browsers ask permission first (CORS preflight), so
      // some other website you visit cannot change your heating.
      if (method !== 'GET' && !req.headers['content-type']?.startsWith('application/json')) {
        throw new HttpError(415, 'send application/json');
      }
      const body = method === 'GET' ? '' : await readBody(req);
      const result = await backend(method, path, body);
      send(res, result.status, result.json);
    } catch (error) {
      if (error instanceof HttpError) send(res, error.status, JSON.stringify({ error: error.message }));
      else if (error instanceof ContractError || error instanceof SyntaxError) {
        send(res, 400, JSON.stringify({ error: error.message }));
      } else {
        console.error('[api]', error);
        send(res, 500, JSON.stringify({ error: 'internal error' }));
      }
    }
    return true;
  };
}

function send(res: ServerResponse, status: number, json: string) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(json);
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function mockBackend(stateFile?: string): Backend {
  let saved: unknown;
  if (stateFile) {
    try {
      saved = JSON.parse(readFileSync(stateFile, 'utf8'));
    } catch {
      // First run, or an unreadable file: start from defaults.
    }
  }
  const mock = new MockThermostat(saved, (state) => {
    if (stateFile) writeFileSync(stateFile, JSON.stringify(state, null, 2));
  });
  return async (method, path, body) => {
    const reply = (value: unknown) => ({ status: 200, json: JSON.stringify(value) });
    if (path === '/api/control') return reply(mock.control(JSON.parse(body)));
    if (path === '/api/schedule' && method === 'PUT') return reply(mock.setSchedule(JSON.parse(body)));
    if (path === '/api/schedule') return reply(mock.getSchedule());
    return reply(mock.getStatus());
  };
}

function proxyBackend(baseUrl: string): Backend {
  return async (method, path, body) => {
    try {
      const response = await fetch(new URL(path, baseUrl), {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : {},
        body: body || undefined,
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
      return { status: response.status, json: await response.text() };
    } catch {
      throw new HttpError(502, 'thermostat unreachable');
    }
  };
}
