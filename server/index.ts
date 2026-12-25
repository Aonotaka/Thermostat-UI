/**
 * Serves the built app and its API from one address.
 *
 *   npm start                                        mock thermostat
 *   THERMOSTAT_URL=http://192.168.1.50 npm start     real thermostat
 */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApiHandler } from './api.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const port = Number(process.env.PORT ?? 8080);
const thermostatUrl = process.env.THERMOSTAT_URL;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

const handleApi = createApiHandler({
  thermostatUrl,
  mockStateFile: join(root, '.mock-state.json'),
});

const server = createServer(async (req, res) => {
  if (await handleApi(req, res)) return;
  let path: string;
  try {
    path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0]!));
  } catch {
    res.writeHead(400).end();
    return;
  }
  const file = join(dist, path.endsWith(sep) ? join(path, 'index.html') : path);
  if (!file.startsWith(dist + sep)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const content = await readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
      // Only /assets/ filenames change with their content.
      'Cache-Control': path.startsWith(`${sep}assets${sep}`)
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
    });
    res.end(content);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found. Did you run "npm run build"?');
  }
});

server.listen(port, () => {
  console.log(`Thermostat: ${thermostatUrl ?? 'mock (set THERMOSTAT_URL to use the real one)'}`);
  console.log(`  This computer:  http://localhost:${port}`);
  for (const address of Object.values(networkInterfaces()).flat()) {
    if (address?.family === 'IPv4' && !address.internal) {
      console.log(`  Your phone:     http://${address.address}:${port}`);
    }
  }
});
