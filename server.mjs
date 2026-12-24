import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const host = '127.0.0.1';
const port = 48426;
const origin = 'http://' + host + ':' + port;
const root = fileURLToPath(new URL('./web/', import.meta.url)).replace(/[\\/]$/, '');
const shouldOpen = process.argv.includes('--open');
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.wasm': 'application/wasm', '.woff2': 'font/woff2'
};

const server = createServer(async (request, response) => {
  if (request.headers.host !== host + ':' + port || !['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(403).end();
    return;
  }
  try {
    const pathname = decodeURIComponent(new URL(request.url, origin).pathname);
    if (pathname === '/__tixu') {
      response.writeHead(200, { 'Content-Type': 'text/plain' }).end('tixu-local');
      return;
    }
    const file = resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(root + sep)) {
      response.writeHead(403).end();
      return;
    }
    const entry = await stat(file);
    if (!entry.isFile()) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, {
      'Content-Type': types[extname(file)] ?? 'application/octet-stream',
      'Content-Length': entry.size,
      'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-cache'
    });
    if (request.method === 'HEAD') response.end();
    else createReadStream(file).on('error', () => response.destroy()).pipe(response);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 400).end();
  }
});

function openBrowser() {
  const command = process.platform === 'win32' ? 'cmd.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/d', '/c', 'start', '', origin] : [origin];
  const browser = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
  browser.on('error', () => console.log(origin));
  browser.unref();
}

server.on('error', async (error) => {
  if (error.code === 'EADDRINUSE') {
    try {
      const existing = await fetch(origin + '/__tixu', { signal: AbortSignal.timeout(1000) });
      if (existing.ok && await existing.text() === 'tixu-local') {
        console.log('TiXu is already running at ' + origin);
        if (shouldOpen) openBrowser();
        return;
      }
    } catch {
      // A different service owns the address.
    }
  }
  console.error('Could not start TiXu at ' + origin + ' (' + error.code + ').');
  process.exitCode = 1;
});

server.listen(port, host, () => {
  console.log('TiXu  ' + origin);
  console.log('Keep this window open to use TiXu. Press Ctrl+C to stop.');
  if (shouldOpen) openBrowser();
});
