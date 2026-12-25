import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, it } from 'vitest';
import { createApiHandler, type ApiOptions } from '../server/api';

const servers: Server[] = [];
async function serve(options: ApiOptions): Promise<string> {
  const handle = createApiHandler(options);
  const server = createServer(async (req, res) => {
    if (!(await handle(req, res))) res.writeHead(404).end();
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
afterEach(() => servers.splice(0).forEach((server) => server.close()));

const post = (url: string, body: string, type = 'application/json') =>
  fetch(`${url}/api/control`, { method: 'POST', body, headers: { 'Content-Type': type } });

it('serves and controls the mock', async () => {
  const url = await serve({});
  const reply = await post(url, '{"targetTempC":99,"mode":"cool"}');
  expect(await reply.json()).toMatchObject({ targetTempC: 30, mode: 'cool', simulated: true });
  expect(await (await fetch(`${url}/api/status`)).json()).toMatchObject({ mode: 'cool' });
});

it('refuses bad requests', async () => {
  const url = await serve({});
  expect((await post(url, 'nope')).status).toBe(400);
  expect((await post(url, '{"mode":"turbo"}')).status).toBe(400);
  expect((await post(url, '{"mode":"off"}', 'text/plain')).status).toBe(415);
  expect((await post(url, `"${'x'.repeat(9000)}"`)).status).toBe(413);
  expect((await fetch(`${url}/api/control`)).status).toBe(405);
  expect((await fetch(`${url}/api/other`)).status).toBe(404);
});

it('forwards to a real thermostat and reports when it is unreachable', async () => {
  const device = await serve({});
  const gateway = await serve({ thermostatUrl: device });
  await post(gateway, '{"fanSpeed":"high"}');
  expect(await (await fetch(`${device}/api/status`)).json()).toMatchObject({ fanSpeed: 'high' });
  const broken = await serve({ thermostatUrl: 'http://127.0.0.1:1' });
  expect((await fetch(`${broken}/api/status`)).status).toBe(502);
});
