import { createServer } from 'node:http';
import { access, readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../dist', import.meta.url));
const port = Number(process.env.PORT ?? 4173);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

await access(resolve(root, 'index.html')).catch(() => {
  throw new Error('Run npm run build before starting the server.');
});

createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname === '/habit-tracker') {
      response.writeHead(308, { Location: '/habit-tracker/' + url.search }).end();
      return;
    }

    const relative = decodeURIComponent(url.pathname).replace(/^\/(?:habit-tracker\/)?/, '');
    const file = resolve(root, relative || 'index.html');
    if (!file.startsWith(root + sep)) {
      response.writeHead(404).end('Missing file');
      return;
    }

    const body = await readFile(file);
    response.writeHead(200, {
      'Content-Type': relative === 'manifest.json' ? 'application/manifest+json' : types[extname(file)],
      'Cache-Control': 'no-cache',
    }).end(body);
  } catch {
    response.writeHead(404).end('Missing file');
  }
}).listen(port, '127.0.0.1', () => {
  console.log('Habit Tracker at http://127.0.0.1:' + port + '/habit-tracker/');
});
