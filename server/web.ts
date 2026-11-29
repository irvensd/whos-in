import { readdir, readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';

const contentTypes: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.otf': 'font/otf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

export async function createWebHandler(root: string) {
  const index = path.join(root, 'index.html');
  await readFile(index).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
    throw new Error('Build the web app with npm run web:build before starting staging.');
  });

  const files = new Map<string, string>();
  for (const entry of await readdir(root, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    files.set(`/${path.relative(root, file).split(path.sep).join('/')}`, file);
  }

  return async (req: IncomingMessage, res: ServerResponse, pathname: string) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { allow: 'GET, HEAD' }).end();
      return;
    }

    let requestPath: string;
    try {
      requestPath = decodeURIComponent(pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }

    const assetPath = /^\/(?:_expo|assets)(?:\/|$)/.test(requestPath) || Boolean(path.posix.extname(requestPath));
    const file = files.get(requestPath) ?? (assetPath ? undefined : index);
    if (!file) {
      res.writeHead(404).end();
      return;
    }

    const body = await readFile(file);
    res.writeHead(200, {
      'cache-control': 'no-cache',
      'content-length': body.byteLength,
      'content-type': contentTypes[path.extname(file)] ?? 'application/octet-stream',
      'x-content-type-options': 'nosniff',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
}
